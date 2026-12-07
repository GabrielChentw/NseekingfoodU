import { spawn, spawnSync } from "node:child_process";
import { startFixtureWorker } from "./fixture-worker.mjs";

process.env.FUNCTIONS_DISCOVERY_TIMEOUT ??= "90";
const e2e = process.argv[2] === "--e2e";
const files = process.argv.slice(2);
if (!e2e && files.some(file => !/^tests\/integration\/[a-z0-9_./-]+\.test\.ts$/i.test(file))) {
  throw new Error("Pass a test file under tests/integration");
}
const command = e2e ? "node node_modules/@playwright/test/cli.js test"
  : ["node node_modules/vitest/vitest.mjs run --no-file-parallelism", ...(files.length ? files : ["tests/integration"])].join(" ");
const build = spawnSync(process.execPath, ["functions/node_modules/typescript/bin/tsc", "-p", "functions/tsconfig.json"], { stdio: "inherit" });
if (build.status !== 0) process.exit(build.status ?? 1);
const emulator = spawn(process.execPath, ["node_modules/firebase-tools/lib/bin/firebase.js", "emulators:exec", "--project", "demo-nseekingfoodu", "--only", "auth,firestore,functions", command], { stdio: "inherit" });
const stop = e2e ? startFixtureWorker() : () => {};
emulator.on("exit", code => { stop(); process.exitCode = code ?? 1; });
