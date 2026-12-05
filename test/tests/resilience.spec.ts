import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

const CONTAINER = "finally-e2e";
const RECONNECTING = "Reconnecting. Showing last received prices.";
const DISCONNECTED = "Disconnected from the backend. Showing last received prices. Retrying.";

test.skip(process.env.E2E_LOCAL === "1", "needs the container that run-container.sh starts");
test.setTimeout(120000);

test("the page survives a backend stop and recovers without a reload", async ({ page }) => {
  await page.goto("/");
  const connection = page.getByTestId("connection-status");
  const banner = page.getByTestId("watchlist-banner");
  await expect(connection).toHaveText("Connected", { timeout: 15000 });
  await page.evaluate(() => ((window as unknown as { marker: string }).marker = "kept"));

  try {
    execFileSync("docker", ["stop", CONTAINER]);
    await expect(connection).toHaveText("Reconnecting", { timeout: 15000 });
    await expect(banner).toHaveText(RECONNECTING);
    await expect(connection).toHaveText("Disconnected", { timeout: 25000 });
    await expect(banner).toHaveText(DISCONNECTED);
  } finally {
    execFileSync("docker", ["start", CONTAINER]);
  }

  await expect(connection).toHaveText("Connected", { timeout: 30000 });
  await expect(page.getByTestId("feed-status")).toHaveText("Healthy Simulator", { timeout: 15000 });
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { marker: string }).marker)).toBe("kept");

  const price = page.getByTestId("price-AAPL");
  const before = await price.textContent();
  await expect(price).not.toHaveText(before!, { timeout: 15000 });
});
