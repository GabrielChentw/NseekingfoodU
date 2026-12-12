import { applicationDefault } from "firebase-admin/app";
import type { RoomTaskPayload, TaskDispatcher } from "../../task-dispatcher.js";

const CLOUD_TASKS_API_BASE = "https://cloudtasks.googleapis.com/v2";

export type CloudTaskDispatcherOptions = {
  projectId: string;
  location: string;
  queue: string;
  targetUrl: string;
  serviceAccountEmail?: string;
  audience?: string;
  fetchFn?: typeof fetch;
  getAccessToken?: () => Promise<string>;
};

function sanitizeTaskId(taskId: string): string {
  const cleaned = taskId.trim().replace(/[^A-Za-z0-9_-]/g, "_");
  if (!cleaned) {
    throw new Error("Invalid Cloud Tasks taskId");
  }
  return cleaned.slice(0, 500);
}

async function defaultGetAccessToken(): Promise<string> {
  const token = await applicationDefault().getAccessToken();
  if (!token?.access_token) {
    throw new Error("Failed to obtain Google Cloud access token");
  }
  return token.access_token;
}

export function createCloudTaskDispatcher(options: CloudTaskDispatcherOptions): TaskDispatcher {
  const projectId = options.projectId.trim();
  const location = options.location.trim();
  const queue = options.queue.trim();
  const targetUrl = options.targetUrl.trim();

  if (!projectId || !location || !queue || !targetUrl) {
    throw new Error("Missing required Cloud Tasks configuration (projectId, location, queue, targetUrl)");
  }

  const fetchFn = options.fetchFn ?? fetch;
  const getAccessToken = options.getAccessToken ?? defaultGetAccessToken;
  const parent = `projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(location)}/queues/${encodeURIComponent(queue)}`;

  return {
    async dispatch({ taskId, runAtMs, payload }: { taskId: string; runAtMs: number; payload: RoomTaskPayload }) {
      const safeId = sanitizeTaskId(taskId);
      const accessToken = await getAccessToken();
      const bodyBase64 = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64");

      const httpRequest: Record<string, unknown> = {
        httpMethod: "POST",
        url: targetUrl,
        headers: { "Content-Type": "application/json" },
        body: bodyBase64,
      };

      if (options.serviceAccountEmail?.trim()) {
        httpRequest.oidcToken = {
          serviceAccountEmail: options.serviceAccountEmail.trim(),
          audience: options.audience?.trim() || targetUrl,
        };
      }

      const taskBody: Record<string, unknown> = {
        name: `${parent}/tasks/${safeId}`,
        httpRequest,
      };

      if (Number.isFinite(runAtMs) && runAtMs > 0) {
        taskBody.scheduleTime = new Date(runAtMs).toISOString();
      }

      const response = await fetchFn(`${CLOUD_TASKS_API_BASE}/${parent}/tasks`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(taskBody),
      });

      if (response.status === 409) {
        return "already_queued";
      }

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(`Cloud Tasks dispatch failed (${response.status}): ${text || response.statusText}`);
      }

      return "queued";
    },
  };
}