import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const local = process.env.E2E_LOCAL === "1";
const fixture = process.env.E2E_FIXTURE === "1";
const port = Number(process.env.E2E_PORT) || (fixture ? 8011 : 8010);
const baseURL = local ? `http://localhost:${port}` : "http://localhost:8000";
const FIXTURE_SPECS = "**/*.fixture.spec.ts";

const env = {
  DB_PATH: join(tmpdir(), `finally-e2e-${process.pid}.db`),
  MASSIVE_API_KEY: "",
  LLM_MOCK: "true",
};

export default defineConfig({
  testDir: "tests",
  testMatch: fixture ? FIXTURE_SPECS : undefined,
  testIgnore: fixture ? undefined : FIXTURE_SPECS,
  workers: 1,
  fullyParallel: false,
  reporter: "line",
  use: { baseURL, channel: "chrome" },
  webServer: local
    ? {
        command: fixture
          ? `uv run uvicorn tests.e2e_support.app:app --port ${port}`
          : `uv run uvicorn app.main:app --port ${port}`,
        cwd: "../backend",
        url: `${baseURL}/api/watchlist`,
        reuseExistingServer: false,
        timeout: 60000,
        env,
      }
    : undefined,
});
