import { createRequire } from "node:module";
import { afterAll, expect, test, vi } from "vitest";

const require = createRequire(import.meta.url);
const { ParamValue, resolveString } = require("firebase-tools/lib/deploy/functions/params.js");
const { getInvokerMembers } = require("firebase-tools/lib/gcp/proto.js");

afterAll(() => vi.unstubAllEnvs());

test("the Google runtime exposes the verified catalog and reserves task delivery for IAM", async () => {
  vi.stubEnv("APP_SERVICES_MODE", "google");
  vi.stubEnv("GCLOUD_PROJECT", "ncu-runtime-test");
  vi.stubEnv("FUNCTIONS_EMULATOR", undefined);
  vi.stubEnv("FIRESTORE_EMULATOR_HOST", undefined);
  vi.stubEnv("GOOGLE_PLACES_API_KEY", "offline-test-key");
  vi.stubEnv("CLOUD_TASKS_TARGET_URL", undefined);
  const { beginRound, fixtureTick, handleRoomTask, listRestaurants } = await import("../../functions/src/index");

  const request = {
    data: {},
    auth: { uid: "test-member" },
  } as Parameters<typeof listRestaurants.run>[0];
  const { restaurants } = await listRestaurants.run(request);
  expect(restaurants).toHaveLength(68);
  expect(restaurants).toContainEqual({ id: "ncu-014", name: "紅樓牛肉麵" });
  expect(restaurants.some(restaurant => restaurant.id === "beef")).toBe(false);
  const invoker = handleRoomTask.__endpoint.httpsTrigger?.invoker?.[0];
  const serviceAccount = "tasks@ncu-runtime-test.iam.gserviceaccount.com";
  const resolvedInvokers = (value: string) => getInvokerMembers([resolveString(invoker, {
    CLOUD_TASKS_INVOKER_SA: new ParamValue(value, false, { string: true }),
  })], "ncu-runtime-test");
  expect(resolvedInvokers(serviceAccount)).toEqual(["serviceAccount:" + serviceAccount]);
  expect(resolvedInvokers("public")).toEqual([]);
  await expect(fixtureTick.run(request)).rejects.toMatchObject({ code: "failed-precondition" });
  await expect(async () => beginRound.run(request)).rejects.toMatchObject({
    code: "failed-precondition",
    message: expect.stringContaining("CLOUD_TASKS_TARGET_URL"),
  });
}, 30_000);
