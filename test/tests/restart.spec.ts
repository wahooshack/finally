import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

const CONTAINER = "finally-e2e";
const SIMULATOR =
  "Backend restarted. Simulator prices were reset and charts cleared. Cash, holdings, trades and earlier history are kept.";

test.skip(process.env.E2E_LOCAL === "1", "needs the container that run-container.sh starts");
test.setTimeout(120000);

test("a restarted backend gives the open page a new session, cleared charts that refill and the strip", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");

  const connection = page.getByTestId("connection-status");
  const feed = page.getByTestId("feed-status");
  const canvas = page.getByTestId("chart-canvas");
  const notice = page.getByTestId("restart-notice");
  const pointCount = async () => Number(await canvas.getAttribute("data-point-count"));

  await expect(connection).toHaveText("Connected", { timeout: 15000 });
  await expect(feed).toHaveText("Healthy Simulator", { timeout: 15000 });
  await page.getByTestId("row-select-MSFT").click();
  await page.getByTestId("watchlist-add-input").fill("zz");
  await expect.poll(pointCount, { timeout: 30000 }).toBeGreaterThanOrEqual(5);
  await page.evaluate(() => ((window as unknown as { marker: string }).marker = "kept"));

  const session = await feed.getAttribute("data-session-id");
  const remembered = await pointCount();
  const tickers = await page.locator('[data-testid^="watchlist-row-"]').evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-testid")),
  );
  expect(tickers).toHaveLength(10);
  await expect(notice).toHaveCount(0);

  execFileSync("docker", ["restart", CONTAINER]);

  await expect(feed).not.toHaveAttribute("data-session-id", session!, { timeout: 30000 });
  await expect(notice).toHaveText(new RegExp(`^${SIMULATOR}\\s*Dismiss$`));
  await expect(connection).toHaveText("Connected", { timeout: 30000 });
  await expect(feed).toHaveText("Healthy Simulator", { timeout: 15000 });
  expect(await page.evaluate(() => (window as unknown as { marker: string }).marker)).toBe("kept");

  expect(
    await page.locator('[data-testid^="watchlist-row-"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-testid"))),
  ).toEqual(tickers);
  await expect(page.getByTestId("watchlist-row-MSFT")).toHaveAttribute("data-selected", "true");
  await expect(page.getByTestId("watchlist-add-input")).toHaveValue("ZZ");

  await expect.poll(pointCount, { timeout: 30000 }).toBeLessThan(remembered);
  const afterReset = await pointCount();
  await expect.poll(pointCount, { timeout: 30000 }).toBeGreaterThan(afterReset);
  await expect(page.getByTestId("row-status-AAPL")).toHaveText("Fresh", { timeout: 15000 });

  await page.getByTestId("restart-dismiss").click();
  await expect(notice).toHaveCount(0);
  expect(errors).toEqual([]);
});
