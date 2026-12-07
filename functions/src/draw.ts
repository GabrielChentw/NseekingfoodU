import { randomInt, randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { Catalog } from "./catalog/catalog.js";
import type { Ballot, RoomPhase, RoundResult } from "./contracts.js";
import { requireRoom, type Clock } from "./rooms.js";

export function expandTickets(ballots: string[][], eligibleIds: string[]) {
  const eligible = new Set(eligibleIds);
  return ballots.flatMap(ballot => ballot.filter(id => eligible.has(id)));
}

export async function finalizeRound(db: Firestore, catalog: Catalog, clock: Clock, roomId: string, nowMs: number):
  Promise<{ phase: RoomPhase; result?: RoundResult | null; retry?: true }> {
  const ref = db.doc("rooms/" + roomId);
  const token = randomUUID();
  const claim = await db.runTransaction(async transaction => {
    const room = requireRoom(await transaction.get(ref));
    if (room.phase === "completed" || room.phase === "no_result") return { phase: room.phase, result: room.result ?? null };
    if (room.phase === "voting" && room.respondedUids.length < room.memberUids.length && nowMs < (room.deadlineAtMs ?? 0)) {
      return { phase: room.phase, retry: true as const };
    }
    if (room.phase === "closing" && nowMs < (room.closingLeaseUntilMs ?? 0)) return { phase: room.phase, retry: true as const };
    if (room.phase !== "voting" && room.phase !== "closing") return { phase: room.phase };
    transaction.update(ref, { phase: "closing", closingToken: token, closingLeaseUntilMs: nowMs + 30_000 });
    return null;
  });
  if (claim) return claim;
  const ballots = (await ref.collection("ballots").get()).docs.map(doc => (doc.data() as Ballot).restaurantIds);
  const storeIds = [...new Set(ballots.flat())];
  const { eligibleIds } = await catalog.resolveEligibility(storeIds, await clock());
  const tickets = expandTickets(ballots, eligibleIds);
  const revealedAtMs = await clock();
  const winningIndex = tickets.length ? randomInt(tickets.length) : -1;
  const result: RoundResult | null = winningIndex >= 0 ?
    { restaurantId: tickets[winningIndex]!, tickets, winningIndex, revealedAtMs } : null;

  return db.runTransaction(async transaction => {
    const room = requireRoom(await transaction.get(ref));
    if (room.phase === "completed" || room.phase === "no_result") return { phase: room.phase, result: room.result ?? null };
    if (room.phase !== "closing" || room.closingToken !== token) return { phase: room.phase, retry: true as const };
    const phase = result ? "completed" : "no_result";
    transaction.update(ref, { phase, result });
    return { phase, result };
  });
}
