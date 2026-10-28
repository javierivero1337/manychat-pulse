import { defineConfig, devices } from "@playwright/test";

// E2E against the built app: seed a db, serve it with the worker off (no network, no gateway), drive Chromium.
const PORT = 3100;
const DATA_DIR = "test-results/e2e-data";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `mkdir -p ${DATA_DIR} && npx tsx test/fixtures/e2e/seed.ts ${DATA_DIR}/pulse.db && node dist/src/main.js`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { PORT: String(PORT), DATA_DIR, WORKER: "off", GATEWAY_KEY: "" },
  },
});
