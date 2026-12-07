import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e", workers: 1, timeout: 120_000,
  expect: { timeout: 20_000 },
  use: { baseURL: "http://127.0.0.1:5173", browserName: "chromium", channel: "chrome", reducedMotion: "reduce" },
  webServer: {
    command: "node node_modules/vite/bin/vite.js --host 127.0.0.1 --strictPort",
    cwd: "./web", url: "http://127.0.0.1:5173", reuseExistingServer: false,
  },
});
