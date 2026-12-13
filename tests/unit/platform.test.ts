import { expect, test } from "vitest";
import { cloudTasksConfig, resolveServicesMode } from "../../functions/src/environment";

test("fixture mode is confined to the local demo project and emulator", () => {
  expect(resolveServicesMode("fixture", "demo-nseekingfoodu", true)).toBe("fixture");
  expect(() => resolveServicesMode("fixture", "trial-project", true)).toThrow(/fixture/);
  expect(() => resolveServicesMode("fixture", "demo-nseekingfoodu", false)).toThrow(/fixture/);
});

test("cloud runtime must explicitly select a real integration", () => {
  expect(resolveServicesMode("google", "trial-project", false)).toBe("google");
  expect(() => resolveServicesMode("google", "demo-nseekingfoodu", false)).toThrow(/mode/);
  expect(() => resolveServicesMode(undefined, "trial-project", false)).toThrow(/mode/);
});

test("Cloud Tasks requires HTTPS and an OIDC invoker even if queue settings default", () => {
  const targetUrl = "https://handletask-example.a.run.app";
  const serviceAccountEmail = "tasks@trial-project.iam.gserviceaccount.com";
  expect(() => cloudTasksConfig("trial-project", { CLOUD_TASKS_TARGET_URL: targetUrl }))
    .toThrow(/CLOUD_TASKS_INVOKER_SA/);
  expect(() => cloudTasksConfig("trial-project", {
    CLOUD_TASKS_TARGET_URL: "http://handletask-example.a.run.app", CLOUD_TASKS_INVOKER_SA: serviceAccountEmail,
  })).toThrow(/HTTPS/);
  expect(cloudTasksConfig("trial-project", {
    CLOUD_TASKS_TARGET_URL: targetUrl, CLOUD_TASKS_INVOKER_SA: serviceAccountEmail,
  })).toEqual({ projectId: "trial-project", location: "asia-east1", queue: "room-settlement", targetUrl, serviceAccountEmail });
});
