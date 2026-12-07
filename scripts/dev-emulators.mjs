import { spawn, spawnSync } from "node:child_process";
import { startFixtureWorker } from "./fixture-worker.mjs";

process.env.FUNCTIONS_DISCOVERY_TIMEOUT ??= "90";
const result = spawnSync(process.execPath, ["functions/node_modules/typescript/bin/tsc", "-p", "functions/tsconfig.json"], { stdio: "inherit" });
if (result.status !== 0) process.exit(result.status ?? 1);
const emulator = spawn(process.execPath, ["node_modules/firebase-tools/lib/bin/firebase.js", "emulators:start", "--project", "demo-nseekingfoodu"], { stdio: "inherit" });
const stop = startFixtureWorker();
emulator.on("exit", code => { stop(); process.exitCode = code ?? 1; });
process.on("SIGINT", () => emulator.kill("SIGINT"));
process.on("SIGTERM", () => emulator.kill("SIGTERM"));
