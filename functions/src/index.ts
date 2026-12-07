import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { createCatalog } from "./catalog/catalog.js";
import { fixturePlaceProvider } from "./catalog/fixture-place-provider.js";
import { fixtureRestaurants } from "./catalog/restaurants.js";
import { resolveServicesMode } from "./environment.js";
import { fixtureTaskDispatcher } from "./fixture-task-dispatcher.js";
import * as social from "./social.js";
import * as rooms from "./rooms.js";
import * as ratings from "./ratings.js";
import { roomTasks } from "./room-tasks.js";
import { finalizeRound } from "./draw.js";
import { documentId } from "./validation.js";

initializeApp();
const db = getFirestore();
const region = { region: "asia-east1" };
const clockRef = db.doc("fixture/internal-clock");
const catalog = createCatalog(fixtureRestaurants, fixturePlaceProvider);
const clock = async () => (await clockRef.get()).get("nowMs") as number | undefined ?? Date.now();
const queue = roomTasks(db, catalog, clock, fixtureTaskDispatcher(db));

function requireFixture() {
  const mode = resolveServicesMode(process.env.APP_SERVICES_MODE, process.env.GCLOUD_PROJECT ?? "",
    process.env.FUNCTIONS_EMULATOR === "true" && Boolean(process.env.FIRESTORE_EMULATOR_HOST));
  if (mode !== "fixture") throw new HttpsError("failed-precondition", "試用版 Google 服務尚未接入");
}

type Input = Record<string, unknown>;
function authenticated<T>(handler: (uid: string, data: Input) => Promise<T> | T) {
  return onCall(region, (request: CallableRequest<unknown>) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "請先登入");
    requireFixture();
    if (!request.data || typeof request.data !== "object" || Array.isArray(request.data)) {
      throw new HttpsError("invalid-argument", "請求資料格式不正確");
    }
    return handler(request.auth.uid, request.data as Input);
  });
}
const roomId = (data: Input) => documentId(data.roomId, "房間");

export const health = onCall(region, () => ({ ok: true }));
export const ensureProfile = authenticated((uid, data) => social.ensureProfile(db, uid, data));
export const requestFriend = authenticated(async (uid, data) => social.requestFriend(db, uid, data, await clock()));
export const acceptFriend = authenticated((uid, data) => social.acceptFriend(db, uid, data));
export const listRestaurants = authenticated(() => ({ restaurants: catalog.list() }));
export const getRestaurantDetails = authenticated(async (_uid, data) =>
  catalog.details(documentId(data.restaurantId, "店家"), await clock()));
export const createRoom = authenticated(async (uid, data) => rooms.createRoom(db, uid, data, await clock()));
export const joinRoom = authenticated((uid, data) => rooms.joinRoom(db, uid, data));
export const beginRound = authenticated((uid, data) => rooms.beginRound(db, catalog, clock, uid, roomId(data)));
export const getRoundClock = authenticated((uid, data) => rooms.getRoundClock(db, clock, uid, roomId(data)));
export const submitBallot = authenticated(async (uid, data) => {
  const id = roomId(data);
  const { shouldFinalize } = await rooms.submitBallot(db, catalog, clock, uid, id, data.restaurantIds);
  if (shouldFinalize) {
    try {
      await finalizeRound(db, catalog, clock, id, await clock());
    } catch (error) {
      console.warn("Queued settlement will retry:", id, error instanceof Error ? error.message : "");
    }
  }
  return { responded: true };
});
export const rateResult = authenticated(async (uid, data) => ratings.rateResult(db, uid, roomId(data), data.score, await clock()));
export const getTrending = authenticated(async (uid, data) => ratings.getTrending(db, uid, roomId(data), await clock()));
export const fixtureTick = onCall(region, async (request: CallableRequest<{ nowMs?: unknown; resetClock?: boolean; clockOnly?: boolean }>) => {
  requireFixture();
  if (request.data?.resetClock) await clockRef.delete();
  if (request.data?.nowMs !== undefined) {
    const { nowMs } = request.data;
    if (typeof nowMs !== "number" || !Number.isSafeInteger(nowMs)) throw new HttpsError("invalid-argument", "Invalid fixture time");
    await clockRef.set({ nowMs });
  }
  return request.data?.clockOnly ? { processed: 0 } : queue.tick();
});
