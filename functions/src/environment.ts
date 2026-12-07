export type ServicesMode = "fixture" | "google";

export function resolveServicesMode(mode: string | undefined, projectId: string, emulator: boolean): ServicesMode {
  if (emulator && (mode === undefined || mode === "fixture")) {
    if (projectId !== "demo-nseekingfoodu") throw new Error("fixture requires demo-nseekingfoodu");
    return "fixture";
  }
  if (mode === "fixture") throw new Error("fixture requires the local emulator");
  if (!emulator && mode === "google") return "google";
  throw new Error("Set the correct app services mode for this environment");
}
