import { randomUUID } from "node:crypto";
import type { DocumentData, DocumentReference, DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Catalog } from "./catalog/catalog.js";
import type { Ballot, Friend, Invite, Profile, RoomView, StartError } from "./contracts.js";
import type { RoomTaskPayload } from "./task-dispatcher.js";
import { distinctIds, documentId } from "./validation.js";

export const ROUND_DURATION_MS = 180_000;
export type Clock = () => Promise<number>;

export function requireRoom(snapshot: DocumentSnapshot): RoomView {
  const room = snapshot.data() as RoomView | undefined;
  if (!room) throw new HttpsError("not-found", "找不到房間");
  return room;
}

export function requireMember(room: RoomView, uid: string) {
  if (!room.memberUids.includes(uid)) throw new HttpsError("permission-denied", "你未加入這個房間");
}

export function writeRoomTask(
  db: Firestore, writer: { set(ref: DocumentReference, data: DocumentData): unknown }, payload: RoomTaskPayload, runAtMs: number,
) {
  const suffix = payload.restaurantId ? "-" + payload.restaurantId + "-" + runAtMs : "";
  const taskId = [payload.roomId, payload.attemptId, payload.kind].join("-") + suffix;
  writer.set(db.doc("roomTasks/" + taskId), { payload, runAtMs, status: "pending" });
}

async function retryRoomWrite<T>(write: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 8; attempt++) {
    try { return await write(); }
    catch (cause) {
      const code = (cause as { code?: unknown } | null)?.code;
      // Concurrent updates to the room or the caller's ballot invalidate a read.
      if (code !== 6 && code !== 9 && code !== 10) throw cause;
      await new Promise(resolve => setTimeout(resolve, 15 * (attempt + 1)));
    }
  }
  throw new HttpsError("aborted", "房間狀態正在更新，請再試一次");
}

export async function createRoom(db: Firestore, uid: string, data: { friendUids?: unknown; requestId?: unknown }, nowMs: number) {
  const friendUids = distinctIds(data.friendUids, "好友").sort();
  const requestId = documentId(data.requestId, "請求代號");
  if (friendUids.includes(uid)) throw new HttpsError("invalid-argument", "房主已在房內");
  if (friendUids.length > 450) throw new HttpsError("invalid-argument", "好友人數超過單次房間容量");
  const requestRef = db.doc("users/" + uid + "/roomRequests/" + requestId);
  const roomRef = db.collection("rooms").doc();
  return db.runTransaction(async transaction => {
    const prior = (await transaction.get(requestRef)).data();
    if (prior) {
      if (JSON.stringify(prior.friendUids) !== JSON.stringify(friendUids)) throw new HttpsError("failed-precondition", "同一次請求的邀請名單已確定");
      return { roomId: prior.roomId as string };
    }
    const profile = (await transaction.get(db.doc("users/" + uid))).data() as Profile | undefined;
    if (!profile) throw new HttpsError("failed-precondition", "請先設定帳號");
    if (friendUids.length) {
      const friends = await transaction.getAll(...friendUids.map(friendUid => db.doc("users/" + uid + "/friends/" + friendUid)));
      if (friends.some(friend => !friend.exists)) throw new HttpsError("permission-denied", "只能邀請好友");
    }
    const host = { uid, displayName: profile.displayName };
    transaction.create(roomRef, {
      hostUid: uid, members: [host], memberUids: [uid], respondedUids: [],
      candidateIds: [], phase: "lobby", createdAtMs: nowMs,
    } satisfies RoomView);
    transaction.create(requestRef, { roomId: roomRef.id, friendUids });
    for (const friendUid of friendUids) {
      transaction.create(db.doc("users/" + friendUid + "/inbox/room-" + roomRef.id), {
        kind: "room", sender: host, status: "pending", roomId: roomRef.id, createdAtMs: nowMs,
      } satisfies Invite);
    }
    return { roomId: roomRef.id };
  });
}

export async function joinRoom(db: Firestore, uid: string, data: { inviteId?: unknown }) {
  const inviteRef = db.doc("users/" + uid + "/inbox/" + documentId(data.inviteId, "房間邀請"));
  return retryRoomWrite(async () => {
    const invitation = await inviteRef.get();
    const invite = invitation.data() as Invite | undefined;
    if (!invite || invite.kind !== "room" || !invite.roomId) throw new HttpsError("not-found", "找不到你的房間邀請");
    const roomRef = db.doc("rooms/" + invite.roomId);
    const snapshot = await roomRef.get();
    const room = requireRoom(snapshot);
    if (room.memberUids.includes(uid)) return { roomId: invite.roomId };
    if (room.phase !== "lobby") throw new HttpsError("failed-precondition", "這輪已開始，請參加下一輪");
    const profile = (await db.doc("users/" + uid).get()).data() as Profile | undefined;
    if (!profile) throw new HttpsError("failed-precondition", "請先設定帳號");
    const member: Friend = { uid, displayName: profile.displayName };
    const batch = db.batch();
    batch.update(roomRef, { memberUids: [...room.memberUids, uid], members: [...room.members, member] }, { lastUpdateTime: snapshot.updateTime! });
    batch.update(inviteRef, { status: "accepted" }, { lastUpdateTime: invitation.updateTime! });
    await batch.commit();
    return { roomId: invite.roomId };
  });
}

const startView = (room: RoomView, nowMs: number) => ({
  phase: room.phase, serverNowMs: nowMs,
  ...(room.deadlineAtMs === undefined ? {} : { deadlineAtMs: room.deadlineAtMs }),
  ...(room.startError ? { startError: room.startError } : {}),
});

export async function beginRound(db: Firestore, catalog: Catalog, clock: Clock, uid: string, roomId: string) {
  const ref = db.doc("rooms/" + roomId);
  const requestedAtMs = await clock();
  const attemptId = randomUUID();
  const claim = await db.runTransaction(async transaction => {
    const room = requireRoom(await transaction.get(ref));
    if (room.hostUid !== uid) throw new HttpsError("permission-denied", "只有房主可以開始");
    if (room.phase !== "lobby" && !(room.phase === "preparing" && (room.prepareLeaseUntilMs ?? 0) <= requestedAtMs)) return room;
    transaction.update(ref, { phase: "preparing", attemptId, prepareLeaseUntilMs: requestedAtMs + 30_000, startError: null });
    return null;
  });
  if (claim) return startView(claim, requestedAtMs);

  const allIds = catalog.list().map(item => item.id);
  const observed = await catalog.resolveEligibility(allIds, requestedAtMs, requestedAtMs + ROUND_DURATION_MS + 30_000);
  const startedAtMs = await clock();
  const deadlineAtMs = startedAtMs + ROUND_DURATION_MS;
  const crossed = observed.nextChecks.filter(check => check.runAtMs <= startedAtMs).map(check => check.restaurantId);
  if (crossed.length) {
    const corrected = await catalog.resolveEligibility(crossed, startedAtMs, deadlineAtMs);
    observed.eligibleIds = observed.eligibleIds.filter(id => !crossed.includes(id)).concat(corrected.eligibleIds);
    observed.unknownIds = observed.unknownIds.filter(id => !crossed.includes(id)).concat(corrected.unknownIds);
    observed.nextChecks = observed.nextChecks.filter(check => !crossed.includes(check.restaurantId)).concat(corrected.nextChecks);
  }
  return db.runTransaction(async transaction => {
    const room = requireRoom(await transaction.get(ref));
    if (room.phase !== "preparing" || room.attemptId !== attemptId) return startView(room, startedAtMs);
    if (!observed.eligibleIds.length) {
      const startError: StartError = allIds.length > 0 && observed.unknownIds.length === allIds.length
        ? "AVAILABILITY_UNAVAILABLE" : "NO_OPEN_RESTAURANTS";
      transaction.update(ref, { phase: "lobby", startError });
      return startView({ ...room, phase: "lobby", startError }, startedAtMs);
    }
    const update = { phase: "voting" as const, startedAtMs, deadlineAtMs, candidateIds: observed.eligibleIds };
    transaction.update(ref, update);
    writeRoomTask(db, transaction, { roomId, attemptId, kind: "deadline" }, deadlineAtMs);
    for (const { restaurantId, runAtMs } of observed.nextChecks.filter(check => check.runAtMs < deadlineAtMs)) {
      writeRoomTask(db, transaction, { roomId, attemptId, kind: "availability_changed", restaurantId }, runAtMs);
    }
    return startView({ ...room, ...update }, startedAtMs);
  });
}

export async function getRoundClock(db: Firestore, clock: Clock, uid: string, roomId: string) {
  const room = requireRoom(await db.doc("rooms/" + roomId).get());
  requireMember(room, uid);
  return { serverNowMs: await clock(), deadlineAtMs: room.deadlineAtMs ?? null };
}

function existingBallot(snapshot: DocumentSnapshot<DocumentData>, restaurantIds: string[]) {
  const ballot = snapshot.data() as Ballot | undefined;
  if (!ballot) return false;
  if (JSON.stringify(ballot.restaurantIds) !== JSON.stringify(restaurantIds)) {
    throw new HttpsError("failed-precondition", "已送出的選擇無法修改");
  }
  return true;
}

export async function submitBallot(db: Firestore, catalog: Catalog, clock: Clock, uid: string, roomId: string, value: unknown) {
  const receivedAtMs = await clock();
  const restaurantIds = distinctIds(value, "店家", 3).sort();
  const ref = db.doc("rooms/" + roomId);
  const ballotRef = ref.collection("ballots").doc(uid);
  const room = requireRoom(await ref.get());
  requireMember(room, uid);
  if (existingBallot(await ballotRef.get(), restaurantIds)) return { shouldFinalize: false };
  if (room.phase !== "voting" || receivedAtMs >= (room.deadlineAtMs ?? 0)) throw new HttpsError("failed-precondition", "投票已結束");
  if (restaurantIds.some(id => !room.candidateIds.includes(id))) throw new HttpsError("failed-precondition", "有店家目前無法選擇");
  const status = await catalog.resolveEligibility(restaurantIds, await clock());
  if (status.eligibleIds.length !== restaurantIds.length) throw new HttpsError("failed-precondition", "有店家已打烊或無法確認營業");

  return retryRoomWrite(async () => {
    const snapshot = await ref.get();
    const current = requireRoom(snapshot);
    requireMember(current, uid);
    const prior = await ballotRef.get();
    if (existingBallot(prior, restaurantIds)) return { shouldFinalize: false };
    if (current.phase !== "voting" || receivedAtMs >= (current.deadlineAtMs ?? 0)) throw new HttpsError("failed-precondition", "投票已結束");
    if (restaurantIds.some(id => !current.candidateIds.includes(id))) throw new HttpsError("failed-precondition", "有店家目前無法選擇");
    const respondedUids = [...current.respondedUids, uid];
    const batch = db.batch();
    batch.create(ballotRef, { restaurantIds, submittedAtMs: receivedAtMs } satisfies Ballot);
    batch.update(ref, { respondedUids }, { lastUpdateTime: snapshot.updateTime! });
    const shouldFinalize = respondedUids.length === current.memberUids.length;
    if (shouldFinalize && current.attemptId) {
      writeRoomTask(db, batch, { roomId, attemptId: current.attemptId, kind: "all_responded" }, receivedAtMs);
    }
    await batch.commit();
    return { shouldFinalize };
  });
}
