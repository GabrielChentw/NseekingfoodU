import { createRequire } from "node:module";
import { afterAll, expect, test } from "vitest";
import { createCatalog } from "../../functions/src/catalog/catalog";
import { fixturePlaceProvider } from "../../functions/src/catalog/fixture-place-provider";
import { fixtureRestaurants } from "../../functions/src/catalog/restaurants";
import { roomTasks } from "../../functions/src/room-tasks";
import { TEST_NOW } from "./client";

const require = createRequire(new URL("../../functions/package.json", import.meta.url));
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Task delivery tests require Firestore Emulator");
const app = initializeApp({ projectId: "demo-nseekingfoodu" }, "task-delivery-tests");
const db: Parameters<typeof roomTasks>[0] = getFirestore(app);
const catalog = createCatalog(fixtureRestaurants, fixturePlaceProvider);
const clock = async () => TEST_NOW;
const payload = { roomId: "deleted-room", attemptId: "test-attempt", kind: "deadline" } as const;

afterAll(() => deleteApp(app));

test("a failed enqueue remains pending and a successful retry schedules the exact task", async () => {
  const task = db.collection("roomTasks").doc();
  const runAtMs = TEST_NOW + 30_000;
  await task.set({ payload, runAtMs, status: "pending" });
  let failed = false;
  const queue = roomTasks(db, catalog, clock, {
    async dispatch(input) {
      expect(input).toEqual({ taskId: task.id, runAtMs, payload });
      if (!failed) {
        failed = true;
        throw new Error("temporary queue failure");
      }
      return "already_queued";
    },
  });

  await expect(queue.enqueue(task.id)).rejects.toThrow("temporary queue failure");
  expect((await task.get()).data()?.status).toBe("pending");
  await queue.enqueue(task.id);
  expect((await task.get()).data()?.status).toBe("queued");
  expect(await queue.deliver(task.id)).toBe(false);
}, 30_000);

test("delivery before the enqueue write can finish without reverting a completed task", async () => {
  const task = db.collection("roomTasks").doc();
  await task.set({ payload, runAtMs: TEST_NOW, status: "pending" });
  let dispatches = 0;
  const queue = roomTasks(db, catalog, clock, {
    async dispatch() {
      dispatches++;
      expect(await queue.deliver(task.id)).toBe(true);
      return "queued";
    },
  });

  await queue.enqueue(task.id);
  expect((await task.get()).data()?.status).toBe("done");
  expect(await queue.deliver(task.id)).toBe(true);
  await queue.enqueue(task.id);
  expect(dispatches).toBe(1);
}, 30_000);
