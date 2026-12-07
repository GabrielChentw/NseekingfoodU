import type { Firestore, QueryDocumentSnapshot } from "firebase-admin/firestore";
import type { Catalog } from "./catalog/catalog.js";
import { finalizeRound } from "./draw.js";
import { requireRoom, writeRoomTask, type Clock } from "./rooms.js";
import type { RoomTaskPayload, TaskDispatcher } from "./task-dispatcher.js";

export type RoomTask = { payload: RoomTaskPayload; runAtMs: number; status: "pending" | "queued" | "done" };

export function roomTasks(db: Firestore, catalog: Catalog, clock: Clock, dispatcher: TaskDispatcher) {
  async function dispatch(snapshot: QueryDocumentSnapshot, task: RoomTask) {
    if (task.status !== "pending") return;
    await dispatcher.dispatch({ taskId: snapshot.id, runAtMs: task.runAtMs, payload: task.payload });
  }

  async function handleRoomTask(payload: RoomTaskPayload) {
    const ref = db.doc("rooms/" + payload.roomId);
    const snapshot = await ref.get();
    if (!snapshot.exists) return true;
    const room = requireRoom(snapshot);
    if (room.attemptId !== payload.attemptId) return true;
    const nowMs = await clock();
    if (payload.kind !== "availability_changed") {
      return !(await finalizeRound(db, catalog, clock, payload.roomId, nowMs)).retry;
    }
    if (room.phase !== "voting" || nowMs >= (room.deadlineAtMs ?? 0) || !payload.restaurantId) return true;
    const restaurantId = payload.restaurantId;
    const eligibility = await catalog.resolveEligibility([restaurantId], nowMs, room.deadlineAtMs);
    if (eligibility.unknownIds.length) {
      // Fail closed in the UI and retry in case the data source recovers.
      await db.runTransaction(async transaction => {
        const latest = requireRoom(await transaction.get(ref));
        if (latest.phase === "voting" && latest.attemptId === payload.attemptId) {
          transaction.update(ref, { candidateIds: latest.candidateIds.filter(id => id !== restaurantId) });
        }
      });
      return false;
    }
    await db.runTransaction(async transaction => {
      const latest = requireRoom(await transaction.get(ref));
      if (latest.phase !== "voting" || latest.attemptId !== payload.attemptId) return;
      const candidateIds = new Set(latest.candidateIds);
      if (eligibility.eligibleIds.length) candidateIds.add(restaurantId);
      else candidateIds.delete(restaurantId);
      transaction.update(ref, { candidateIds: [...candidateIds] });
      for (const check of eligibility.nextChecks) writeRoomTask(db, transaction, payload, check.runAtMs);
    });
    return true;
  }

  async function recoverOverdue(nowMs: number) {
    const [voting, closing] = await Promise.all([
      db.collection("rooms").where("phase", "==", "voting").where("deadlineAtMs", "<=", nowMs).limit(25).get(),
      db.collection("rooms").where("phase", "==", "closing").where("closingLeaseUntilMs", "<=", nowMs).limit(25).get(),
    ]);
    for (const room of [...voting.docs, ...closing.docs]) await finalizeRound(db, catalog, clock, room.id, nowMs);
  }

  async function tick() {
    const nowMs = await clock();
    const due = await db.collection("roomTasks").where("status", "in", ["pending", "queued"])
      .where("runAtMs", "<=", nowMs).orderBy("runAtMs").limit(200).get();
    let processed = 0;
    for (const snapshot of due.docs) {
      const task = snapshot.data() as RoomTask;
      try {
        await dispatch(snapshot, task);
        if (await handleRoomTask(task.payload)) {
          await snapshot.ref.update({ status: "done" });
          processed++;
        }
      } catch (error) {
        console.warn("Room task will retry:", snapshot.id, error instanceof Error ? error.message : "task failed");
      }
    }
    await recoverOverdue(nowMs);
    return { processed };
  }
  return { handleRoomTask, recoverOverdue, tick };
}
