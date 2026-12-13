import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { defineSecret, defineString } from "firebase-functions/params";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { HttpsError, onCall, onRequest, type CallableRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { createCatalog } from "./catalog/catalog.js";
import { fixturePlaceProvider } from "./catalog/fixture-place-provider.js";
import type { PlaceDataProvider } from "./catalog/place-provider.js";
import { fixtureRestaurants, googleRestaurants } from "./catalog/restaurants.js";
import { cloudTasksConfig, cloudTasksInvokerPattern, resolveServicesMode } from "./environment.js";
import { fixtureTaskDispatcher } from "./fixture-task-dispatcher.js";
import { createCloudTaskDispatcher } from "./integrations/google/cloud-task-dispatcher.js";
import { createGooglePlacesProvider } from "./integrations/google/places-provider.js";
import * as social from "./social.js";
import * as rooms from "./rooms.js";
import * as ratings from "./ratings.js";
import { roomTasks } from "./room-tasks.js";
import { finalizeRound } from "./draw.js";
import type { TaskDispatcher } from "./task-dispatcher.js";
import { documentId } from "./validation.js";

const app = initializeApp();
const db = getFirestore(app);
const region = { region: "asia-east1" };
const placesKey = defineSecret("GOOGLE_PLACES_API_KEY");
const functionsEmulator = process.env.FUNCTIONS_EMULATOR === "true";
const tasksInvoker = functionsEmulator ? undefined : defineString("CLOUD_TASKS_INVOKER_SA", {
  input: { text: { validationRegex: cloudTasksInvokerPattern, validationErrorMessage: "Use a Google Cloud service account email" } },
});
// Resolve the principal during deployment so Firebase preserves its IAM grant on updates.
const taskHandlerInvoker = tasksInvoker?.equals("public").thenElse("private", tasksInvoker).toCEL() ?? "private";
const placesOptions = { ...region, timeoutSeconds: 120, secrets: functionsEmulator ? [] : [placesKey] };
const clockRef = db.doc("fixture/internal-clock");
const projectId = process.env.GCLOUD_PROJECT ?? app.options.projectId ?? "";
const fixtureCatalog = createCatalog(fixtureRestaurants, fixturePlaceProvider);
const fixtureClock = async () => (await clockRef.get()).get("nowMs") as number | undefined ?? Date.now();
const fixture = {
  catalog: fixtureCatalog, clock: fixtureClock,
  queue: roomTasks(db, fixtureCatalog, fixtureClock, fixtureTaskDispatcher(db)),
};

let placesProvider: PlaceDataProvider | undefined;
function googlePlaces() {
  return placesProvider ??= createGooglePlacesProvider({ apiKey: placesKey.value() ?? "" });
}

let cloudDispatcher: TaskDispatcher | undefined;
function googleTasks() {
  return cloudDispatcher ??= createCloudTaskDispatcher(cloudTasksConfig(projectId, process.env));
}

const googleCatalog = createCatalog(googleRestaurants, { lookup: input => googlePlaces().lookup(input) });
const googleClock = async () => Date.now();
const google: typeof fixture = {
  catalog: googleCatalog, clock: googleClock,
  queue: roomTasks(db, googleCatalog, googleClock, {
    dispatch: input => googleTasks().dispatch(input),
  }),
};

function servicesMode() {
  if (functionsEmulator !== Boolean(process.env.FIRESTORE_EMULATOR_HOST)) {
    throw new Error("Functions and Firestore emulators must be used together");
  }
  return resolveServicesMode(process.env.APP_SERVICES_MODE, projectId, functionsEmulator);
}

function requireFixture() {
  if (!functionsEmulator || servicesMode() !== "fixture") {
    throw new HttpsError("failed-precondition", "僅供本機模擬器使用");
  }
}

function services(usesPlaces: boolean) {
  try {
    if (servicesMode() === "fixture") return fixture;
    if (usesPlaces) googlePlaces();
    return google;
  } catch (error) {
    throw new HttpsError("failed-precondition", error instanceof Error ? error.message : "應用程式服務設定不完整");
  }
}

type Input = Record<string, unknown>;
function authenticated<T>(handler: (uid: string, data: Input, backend: typeof fixture) => Promise<T> | T, usesPlaces = false) {
  return onCall(usesPlaces ? placesOptions : region, (request: CallableRequest<unknown>) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "請先登入");
    if (!request.data || typeof request.data !== "object" || Array.isArray(request.data)) {
      throw new HttpsError("invalid-argument", "請求資料格式不正確");
    }
    return handler(request.auth.uid, request.data as Input, services(usesPlaces));
  });
}
const roomId = (data: Input) => documentId(data.roomId, "房間");

export const health = onCall(region, () => ({ ok: true }));
export const ensureProfile = authenticated((uid, data) => social.ensureProfile(db, uid, data));
export const requestFriend = authenticated(async (uid, data, { clock }) => social.requestFriend(db, uid, data, await clock()));
export const acceptFriend = authenticated((uid, data) => social.acceptFriend(db, uid, data));
export const listRestaurants = authenticated((_uid, _data, { catalog }) => ({ restaurants: catalog.list() }));
export const getRestaurantDetails = authenticated(async (_uid, data, { catalog, clock }) =>
  catalog.details(documentId(data.restaurantId, "店家"), await clock()), true);
export const createRoom = authenticated(async (uid, data, { clock }) => rooms.createRoom(db, uid, data, await clock()));
export const joinRoom = authenticated((uid, data) => rooms.joinRoom(db, uid, data));
export const beginRound = authenticated((uid, data, backend) => {
  if (backend === google) {
    try { googleTasks(); }
    catch (error) {
      throw new HttpsError("failed-precondition", error instanceof Error ? error.message : "雲端任務設定不完整");
    }
  }
  return rooms.beginRound(db, backend.catalog, backend.clock, uid, roomId(data));
}, true);
export const getRoundClock = authenticated((uid, data, { clock }) => rooms.getRoundClock(db, clock, uid, roomId(data)));
export const submitBallot = authenticated(async (uid, data, { catalog, clock }) => {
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
}, true);
export const rateResult = authenticated(async (uid, data, { clock }) => ratings.rateResult(db, uid, roomId(data), data.score, await clock()));
export const getTrending = authenticated(async (uid, data, { clock }) => ratings.getTrending(db, uid, roomId(data), await clock()));

export const enqueueRoomTask = onDocumentCreated({ ...region, document: "roomTasks/{taskId}", retry: true }, async event => {
  if (functionsEmulator) return;
  await services(false).queue.enqueue(event.params.taskId);
});

export const handleRoomTask = onRequest({ ...placesOptions, invoker: taskHandlerInvoker }, async (request, response) => {
  if (functionsEmulator) {
    response.status(404).end();
    return;
  }
  if (request.method !== "POST") {
    response.set("Allow", "POST").status(405).end();
    return;
  }
  // Cloud Run IAM authenticates the caller. The header selects a task already stored by this app.
  let taskId: string;
  try { taskId = documentId(request.get("X-CloudTasks-TaskName"), "任務代號"); }
  catch { response.status(400).end(); return; }
  const done = await services(true).queue.deliver(taskId);
  response.status(done ? 204 : 503).end();
});

export const recoverOverdue = onSchedule({
  ...placesOptions, schedule: "*/2 * * * *", timeZone: "Asia/Taipei", timeoutSeconds: 300,
}, async () => {
  if (functionsEmulator) return;
  const { queue, clock } = services(true);
  const nowMs = await clock();
  const results = await Promise.allSettled([queue.enqueuePending(), queue.recoverOverdue(nowMs)]);
  for (const result of results) if (result.status === "rejected") throw result.reason;
});

export const fixtureTick = onCall(region, async (request: CallableRequest<{ nowMs?: unknown; resetClock?: boolean; clockOnly?: boolean }>) => {
  requireFixture();
  if (request.data?.resetClock) await clockRef.delete();
  if (request.data?.nowMs !== undefined) {
    const { nowMs } = request.data;
    if (typeof nowMs !== "number" || !Number.isSafeInteger(nowMs)) throw new HttpsError("invalid-argument", "Invalid fixture time");
    await clockRef.set({ nowMs });
  }
  return request.data?.clockOnly ? { processed: 0 } : fixture.queue.tick();
});
