import { expect, test, type Page } from "@playwright/test";
import { installFakeStream, quote, TEN } from "./fake-stream";

const TITLES = ["Watchlist", "Trade", "Chart", "Heatmap", "P&L", "Positions", "Trades", "AI Chat"];

const panel = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

async function box(page: Page, name: string) {
  const b = await panel(page, name).boundingBox();
  expect(b, `${name} panel has a box`).not.toBeNull();
  return b!;
}

async function openPage(page: Page, width: number, height: number) {
  const feedRequests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/stream")) feedRequests.push(r.url());
  });
  await page.setViewportSize({ width, height });
  await installFakeStream(page, TEN.map((t) => quote(t)));
  await page.route("**/api/portfolio", (route) =>
    route.fulfill({
      json: {
        state_version: 0,
        as_of: "2026-11-16T15:00:00.000Z",
        cash_balance: 10000,
        total_value: 10000,
        profit: 0,
        valuation_status: "fresh",
        positions: [],
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByTestId("watchlist-row-AAPL")).toBeVisible();
  return feedRequests;
}

async function expectSharedParts(page: Page, feedRequests: string[]) {
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(TITLES);
  await expect(page.getByTestId("not-available-yet")).toHaveCount(3);
  await expect(page.getByTestId("not-available-yet")).toHaveText(Array(3).fill("Not available yet"));
  for (const [id, label] of [
    ["header-total", "Total"],
    ["header-cash", "Cash"],
  ]) {
    await expect(page.getByTestId(id)).toHaveText("$10,000.00");
    await expect(page.getByTestId(id).locator("..")).toContainText(label);
  }
  expect(feedRequests).toEqual([]);
}

/** The Chart panel spans the center column at the top and holds its 32px header. */
async function expectChartPlace(page: Page) {
  const chart = await box(page, "Chart");
  const heatmap = await box(page, "Heatmap");
  const pnl = await box(page, "P&L");
  expect(chart.x).toBe(heatmap.x);
  expect(chart.width).toBe(pnl.x + pnl.width - heatmap.x);
  expect(chart.y + chart.height).toBeLessThan(heatmap.y);
  expect((await page.getByTestId("chart-header").boundingBox())!.height).toBe(32);
  return chart;
}

async function noPageScroll(page: Page) {
  return page.evaluate(() => {
    const d = document.documentElement;
    return { vertical: d.scrollHeight > innerHeight, horizontal: d.scrollWidth > d.clientWidth };
  });
}

test("1440 x 900: full grid fits without scroll", async ({ page }) => {
  const feed = await openPage(page, 1440, 900);
  await expectSharedParts(page, feed);

  expect(await noPageScroll(page)).toEqual({ vertical: false, horizontal: false });
  const center = await page.getByTestId("center-column").evaluate((el) => ({
    scroll: el.scrollHeight,
    client: el.clientHeight,
  }));
  expect(center.scroll).toBeLessThanOrEqual(center.client);

  expect((await box(page, "Watchlist")).width).toBe(320);
  expect((await box(page, "Trade")).height).toBe(112);
  expect((await box(page, "AI Chat")).width).toBe(320);
  await expect(panel(page, "AI Chat").getByRole("textbox", { name: "Message" })).toBeVisible();
  await expect(panel(page, "AI Chat").getByRole("button", { name: "Open chat" })).toBeHidden();
  expect((await page.locator("header").boundingBox())!.height).toBe(40);

  expect((await expectChartPlace(page)).height).toBeGreaterThan(320);
  expect((await box(page, "Heatmap")).y).toBe((await box(page, "P&L")).y);
  expect((await box(page, "Positions")).y).toBe((await box(page, "Trades")).y);
});

test("1024 x 768: chat rail, scrolling center, header and watchlist stay in view", async ({
  page,
}) => {
  const feed = await openPage(page, 1024, 768);
  await expectSharedParts(page, feed);

  expect(await noPageScroll(page)).toEqual({ vertical: false, horizontal: false });
  expect((await expectChartPlace(page)).height).toBe(320);
  expect((await box(page, "AI Chat")).width).toBe(40);
  await expect(panel(page, "AI Chat").getByRole("button", { name: "Open chat" })).toBeVisible();
  await expect(panel(page, "AI Chat").getByRole("textbox", { name: "Message" })).toBeHidden();

  const centerLocator = page.getByTestId("center-column");
  const center = await centerLocator.evaluate((el) => ({
    scroll: el.scrollHeight,
    client: el.clientHeight,
  }));
  expect(center.scroll).toBeGreaterThan(center.client);
  await centerLocator.evaluate((el) => el.scrollTo(0, el.scrollHeight));

  const header = (await page.locator("header").boundingBox())!;
  const watchlist = await box(page, "Watchlist");
  expect(header.y).toBeGreaterThanOrEqual(0);
  expect(watchlist.y + watchlist.height).toBeLessThanOrEqual(768);

  const centerBox = (await centerLocator.boundingBox())!;
  const positions = await box(page, "Positions");
  const trades = await box(page, "Trades");
  expect(positions.width).toBe(centerBox.width);
  expect(trades.width).toBe(centerBox.width);
  expect(trades.y).toBeGreaterThan(positions.y);

  const lines = page.getByTestId("not-available-yet");
  for (let i = 0; i < (await lines.count()); i++) {
    const line = lines.nth(i);
    if (!(await line.isVisible())) continue;
    const inner = (await line.boundingBox())!;
    const outer = (await line.locator("xpath=ancestor::section[1]").boundingBox())!;
    expect(inner.x).toBeGreaterThanOrEqual(outer.x);
    expect(inner.y).toBeGreaterThanOrEqual(outer.y);
    expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);
  }
});

test("1000 x 768: below the minimum width the page scrolls horizontally", async ({ page }) => {
  const feed = await openPage(page, 1000, 768);
  await expectSharedParts(page, feed);
  expect((await noPageScroll(page)).horizontal).toBe(true);
  expect((await expectChartPlace(page)).height).toBe(320);
});
