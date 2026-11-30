import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const local = process.env.E2E_LOCAL === "1";
const baseURL = local ? "http://localhost:8010" : "http://localhost:8000";

export default defineConfig({
  testDir: "tests",
  workers: 1,
  fullyParallel: false,
  reporter: "line",
  use: { baseURL, channel: "chrome" },
  webServer: local
    ? {
        command: "uv run uvicorn app.main:app --port 8010",
        cwd: "../backend",
        url: `${baseURL}/api/watchlist`,
        reuseExistingServer: false,
        timeout: 60000,
        env: {
          DB_PATH: join(tmpdir(), `finally-e2e-${process.pid}.db`),
          MASSIVE_API_KEY: "",
          LLM_MOCK: "true",
        },
      }
    : undefined,
});
