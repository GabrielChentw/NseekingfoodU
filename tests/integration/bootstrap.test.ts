import { describe, expect, it } from "vitest";

describe("local platform", () => {
  it("serves the public health check", async () => {
    const response = await fetch("http://127.0.0.1:5001/demo-nseekingfoodu/asia-east1/health", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: {} }),
    });
    expect(response.status).toBe(200);
    expect((await response.json()).result).toEqual({ ok: true });
  }, 20000);

  it("denies room reads without credentials", async () => {
    const response = await fetch("http://127.0.0.1:8080/v1/projects/demo-nseekingfoodu/databases/(default)/documents/rooms/no-room");
    expect(response.status).toBe(403);
  });

  it("keeps the production task handler unavailable in the local demo project", async () => {
    const response = await fetch("http://127.0.0.1:5001/demo-nseekingfoodu/asia-east1/handleRoomTask", {
      method: "POST",
      headers: { "x-cloudtasks-taskname": "demo-task" },
    });
    expect(response.status).toBe(404);
  }, 20000);
});
