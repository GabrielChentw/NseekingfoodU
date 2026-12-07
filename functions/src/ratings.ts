import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { RankingEntry, Rating } from "./contracts.js";
import { requireMember, requireRoom } from "./rooms.js";

const WEEK_MS = 604_800_000;

export async function rateResult(db: Firestore, uid: string, roomId: string, score: unknown, nowMs: number) {
  if (typeof score !== "number" || !Number.isInteger(score) || score < 1 || score > 5) {
    throw new HttpsError("invalid-argument", "松果分數須為 1 到 5 顆");
  }
  const roomRef = db.doc("rooms/" + roomId);
  const ratingRef = db.doc("ratings/" + roomId + "_" + uid);
  return db.runTransaction(async transaction => {
    const room = requireRoom(await transaction.get(roomRef));
    requireMember(room, uid);
    if (room.phase !== "completed" || !room.result) throw new HttpsError("failed-precondition", "輪盤揭曉後才能評分");
    const prior = (await transaction.get(ratingRef)).data() as Rating | undefined;
    if (prior && prior.score !== score) throw new HttpsError("failed-precondition", "本輪已給過松果");
    if (!prior) transaction.create(ratingRef, {
      roomId, uid, score, createdAtMs: nowMs, restaurantId: room.result.restaurantId,
    } satisfies Rating);
    return { recorded: true as const };
  });
}

export async function getTrending(db: Firestore, uid: string, roomId: string, nowMs: number) {
  const room = requireRoom(await db.doc("rooms/" + roomId).get());
  requireMember(room, uid);
  const candidateIds = new Set(room.candidateIds);
  if (room.phase !== "voting" || !candidateIds.size) return { entries: [] };
  const snapshots = await db.collection("ratings").where("createdAtMs", ">=", nowMs - WEEK_MS).where("createdAtMs", "<=", nowMs).get();
  const aggregated = new Map<string, RankingEntry>();
  for (const doc of snapshots.docs) {
    const { restaurantId, score } = doc.data() as Rating;
    if (!candidateIds.has(restaurantId)) continue;
    const entry = aggregated.get(restaurantId) ?? { restaurantId, pinecones: 0, ratingCount: 0 };
    entry.pinecones += score;
    entry.ratingCount++;
    aggregated.set(restaurantId, entry);
  }
  return { entries: [...aggregated.values()].sort((a, b) =>
    b.pinecones - a.pinecones || b.ratingCount - a.ratingCount || a.restaurantId.localeCompare(b.restaurantId)) };
}
