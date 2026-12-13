import { describe, expect, it, vi } from "vitest";
import { createCloudTaskDispatcher } from "../../functions/src/integrations/google/cloud-task-dispatcher";

describe("Google CloudTaskDispatcher", () => {
  const baseOptions = {
    projectId: "nseekingfoodu-trial-bd490",
    location: "asia-east1",
    queue: "room-settlement",
    targetUrl: "https://asia-east1-nseekingfoodu-trial-bd490.cloudfunctions.net/handleRoomTask",
    serviceAccountEmail: "tasks-invoker@nseekingfoodu-trial-bd490.iam.gserviceaccount.com",
    getAccessToken: async () => "fake-access-token",
  };

  it("rejects incomplete configuration", () => {
    expect(() =>
      createCloudTaskDispatcher({ ...baseOptions, queue: "   " }),
    ).toThrow(/Missing required Cloud Tasks configuration/);
  });

  it("dispatches a scheduled HTTP task with base64 payload and OIDC token", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ name: "ok" }), { status: 200 }),
    );
    const dispatcher = createCloudTaskDispatcher({ ...baseOptions, fetchFn });
    const runAtMs = Date.parse("2030-01-01T12:03:00Z");

    const result = await dispatcher.dispatch({
      taskId: "room-1:attempt-1:deadline",
      runAtMs,
      payload: { roomId: "room-1", attemptId: "attempt-1", kind: "deadline" },
    });

    expect(result).toBe("queued");
    expect(fetchFn).toHaveBeenCalledTimes(1);

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(
      "https://cloudtasks.googleapis.com/v2/projects/nseekingfoodu-trial-bd490/locations/asia-east1/queues/room-settlement/tasks",
    );
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer fake-access-token");

    const body = JSON.parse(String(init?.body));
    expect(body.name).toBe(
      "projects/nseekingfoodu-trial-bd490/locations/asia-east1/queues/room-settlement/tasks/room-1_attempt-1_deadline",
    );
    expect(body.scheduleTime).toBe("2030-01-01T12:03:00.000Z");
    expect(body.httpRequest.oidcToken).toEqual({
      serviceAccountEmail: baseOptions.serviceAccountEmail,
      audience: baseOptions.targetUrl,
    });
    expect(JSON.parse(Buffer.from(body.httpRequest.body, "base64").toString("utf-8"))).toEqual({
      roomId: "room-1",
      attemptId: "attempt-1",
      kind: "deadline",
    });
  });

  it("returns already_queued when Cloud Tasks responds with 409 ALREADY_EXISTS", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 409, status: "ALREADY_EXISTS" } }), { status: 409 }),
    );
    const dispatcher = createCloudTaskDispatcher({ ...baseOptions, fetchFn });

    const result = await dispatcher.dispatch({
      taskId: "dup-task",
      runAtMs: Date.parse("2030-01-01T12:03:00Z"),
      payload: { roomId: "room-1", attemptId: "attempt-1", kind: "all_responded" },
    });

    expect(result).toBe("already_queued");
  });

  it("throws on upstream 5xx errors so the caller can retry", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("Service Unavailable", { status: 503 }),
    );
    const dispatcher = createCloudTaskDispatcher({ ...baseOptions, fetchFn });

    await expect(
      dispatcher.dispatch({
        taskId: "fail-task",
        runAtMs: Date.parse("2030-01-01T12:03:00Z"),
        payload: { roomId: "room-1", attemptId: "attempt-1", kind: "deadline" },
      }),
    ).rejects.toThrow(/Cloud Tasks dispatch failed \(503\)/);
  });
});