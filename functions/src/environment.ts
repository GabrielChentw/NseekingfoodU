export type ServicesMode = "fixture" | "google";
export const cloudTasksInvokerPattern = /^[a-z0-9][a-z0-9._-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.gserviceaccount\.com$/;

export function resolveServicesMode(mode: string | undefined, projectId: string, emulator: boolean): ServicesMode {
  if (emulator && (mode === undefined || mode === "fixture")) {
    if (projectId !== "demo-nseekingfoodu") throw new Error("fixture requires demo-nseekingfoodu");
    return "fixture";
  }
  if (mode === "fixture") throw new Error("fixture requires the local emulator");
  if (!emulator && mode === "google" && projectId && !projectId.startsWith("demo-")) return "google";
  throw new Error("Set the correct app services mode for this environment");
}

export function cloudTasksConfig(projectId: string, env: NodeJS.ProcessEnv) {
  const targetUrl = env.CLOUD_TASKS_TARGET_URL?.trim();
  const target = URL.parse(targetUrl ?? "");
  if (!targetUrl || !target || target.protocol !== "https:" || target.username || target.password || target.search || target.hash) {
    throw new Error("CLOUD_TASKS_TARGET_URL must be the HTTPS function URL without credentials, query or fragment");
  }
  const serviceAccountEmail = env.CLOUD_TASKS_INVOKER_SA?.trim();
  if (!serviceAccountEmail || !cloudTasksInvokerPattern.test(serviceAccountEmail)) {
    throw new Error("Set CLOUD_TASKS_INVOKER_SA to the Cloud Tasks OIDC service account email");
  }
  return {
    projectId,
    location: env.CLOUD_TASKS_LOCATION?.trim() || "asia-east1",
    queue: env.CLOUD_TASKS_QUEUE?.trim() || "room-settlement",
    targetUrl,
    serviceAccountEmail,
  };
}
