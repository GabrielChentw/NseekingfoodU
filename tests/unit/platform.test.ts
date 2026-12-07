import { expect, test } from "vitest";
import { resolveServicesMode } from "../../functions/src/environment";

test("fixture mode is confined to the local demo project and emulator", () => {
  expect(resolveServicesMode("fixture", "demo-nseekingfoodu", true)).toBe("fixture");
  expect(() => resolveServicesMode("fixture", "trial-project", true)).toThrow(/fixture/);
  expect(() => resolveServicesMode("fixture", "demo-nseekingfoodu", false)).toThrow(/fixture/);
});

test("cloud runtime must explicitly select a real integration", () => {
  expect(resolveServicesMode("google", "trial-project", false)).toBe("google");
  expect(() => resolveServicesMode(undefined, "trial-project", false)).toThrow(/mode/);
});
