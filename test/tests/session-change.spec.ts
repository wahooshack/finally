import { expect, test, type Page } from "@playwright/test";
import type { WatchlistItem } from "../../frontend/lib/types";
import { installFakeStream, quote, TEN } from "./fake-stream";

const T0 = "2026-11-16T15:00:00.000Z";
const UP = "rgb(63, 185, 80)";
const DOWN = "rgb(248, 81, 73)";
const MUTED = "rgb(139, 148, 158)";

const row = (page: Page, ticker: string) => page.getByTestId(`watchlist-row-${ticker}`);
const change = (page: Page, ticker: string) => page.getByTestId(`row-change-${ticker}`);
const colorOf = (page: Page, ticker: string) =>
  change(page, ticker).evaluate((el) => getComputedStyle(el).color);

function fresh(ticker: string, value: number, baseline: number | null, percent: number | null) {
  return quote(ticker, {
    price: value,
    quoted_at: T0,
    fetched_at: T0,
    status: "fresh",
    session_baseline: baseline,
    session_change_percent: percent,
  });
}

/** Open the page on a fake clock paused one second after T0, so row ages are exact. */
async function open(page: Page, items: WatchlistItem[]) {
  await page.clock.install({ time: new Date(Date.parse(T0) - 9000) }); // nine seconds early: a slow load cannot pass the pause
  await installFakeStream(page, items);
  await page.goto("/");
  await expect(row(page, items[0].ticker)).toBeVisible();
  await page.clock.pauseAt(new Date(Date.parse(T0) + 1000));
}

test("positive, negative, zero and null session changes show sign, colour and baseline title", async ({
  page,
}) => {
  await open(page, [
    fresh("AAPL", 190.5, 190, 0.2632),
    fresh("GOOGL", 180, 200, -10),
    fresh("MSFT", 400, 400, 0),
    fresh("AMZN", 10, null, null),
  ]);

  await expect(change(page, "AAPL")).toHaveText("+0.26%");
  await expect(change(page, "AAPL")).toHaveAttribute("data-sign", "up");
  expect(await colorOf(page, "AAPL")).toBe(UP);
  await expect(change(page, "AAPL")).toHaveAttribute(
    "title",
    "Change since the backend session began (baseline 190.00)",
  );

  await expect(change(page, "GOOGL")).toHaveText("-10.00%");
  await expect(change(page, "GOOGL")).toHaveAttribute("data-sign", "down");
  expect(await colorOf(page, "GOOGL")).toBe(DOWN);

  await expect(change(page, "MSFT")).toHaveText("0.00%");
  await expect(change(page, "MSFT")).toHaveAttribute("data-sign", "flat");
  expect(await colorOf(page, "MSFT")).toBe(MUTED);

  await expect(change(page, "AMZN")).toHaveText("--");
  expect(await colorOf(page, "AMZN")).toBe(MUTED);
  await expect(change(page, "AMZN")).toHaveAttribute("title", "No session baseline yet");
});

test("a stale row shows its change muted, and a fresh row mutes after 60 s without a message", async ({
  page,
}) => {
  await open(page, [
    { ...fresh("TSLA", 100, 80, 25), status: "stale" },
    fresh("NVDA", 100, 80, 25),
  ]);
  await expect(change(page, "TSLA")).toHaveText("+25.00%");
  expect(await colorOf(page, "TSLA")).toBe(MUTED);
  await expect(change(page, "NVDA")).toHaveText("+25.00%");
  expect(await colorOf(page, "NVDA")).toBe(UP);

  await page.clock.runFor(61_000);
  await expect(change(page, "NVDA")).toHaveText("+25.00%");
  expect(await colorOf(page, "NVDA")).toBe(MUTED);
});

test("a newly added ticker waits with Unavailable and -- until its first quote", async ({
  page,
}) => {
  await open(page, [quote("NVDA"), fresh("META", 300, 300, 0)]);
  await expect(page.getByTestId("price-NVDA")).toHaveText("Waiting");
  await expect(page.getByTestId("row-status-NVDA")).toHaveText("Unavailable");
  await expect(change(page, "NVDA")).toHaveText("--");
  expect(await colorOf(page, "NVDA")).toBe(MUTED);
  await expect(change(page, "NVDA")).toHaveAttribute("title", "No session baseline yet");
  await expect(page.getByTestId("price-META")).toHaveText("300.00");
});

test("the widest session changes keep their text within 7 characters and never wrap", async ({
  page,
}) => {
  const cases: [string, number, string][] = [
    ["AAPL", 1234.4, "+1234%"],
    ["GOOGL", -100, "-100.0%"],
    ["MSFT", 99999, "+99999%"],
    ["AMZN", -99.996, "-100.0%"],
  ];
  await open(page, cases.map(([t, percent]) => fresh(t, 100, 10, percent)));
  for (const [ticker, , text] of cases) {
    await expect(change(page, ticker)).toHaveText(text);
    expect(text.length).toBeLessThanOrEqual(7);
    const box = await change(page, ticker).evaluate((el) => {
      const cell = el.parentElement!;
      return { height: el.getBoundingClientRect().height, fits: cell.scrollWidth <= cell.clientWidth };
    });
    expect(box.height).toBeLessThanOrEqual(20);
    expect(box.fits).toBe(true);
  }
});

test("rows keep 48px, prices start in one column and the change ends at the left block's edge", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const prices = [5.25, 190.5, 1234.56, 99999.99];
  const items = prices.map((p, i) => fresh(["AAPL", "GOOGL", "MSFT", "AMZN"][i], p, 5, i - 1.5));
  await open(page, items);

  const geometry = [];
  for (const { ticker } of items) {
    const r = (await row(page, ticker).boundingBox())!;
    const price = (await page.getByTestId(`price-${ticker}`).boundingBox())!;
    const time = (await page.getByTestId(`quote-time-${ticker}`).boundingBox())!;
    const chg = (await change(page, ticker).boundingBox())!;
    const spark = (await page.getByTestId(`row-sparkline-${ticker}`).boundingBox())!;
    geometry.push({ height: r.height, priceX: price.x, chgRight: chg.x + chg.width, timeRight: time.x + time.width, spark });
  }
  expect(new Set(geometry.map((g) => g.height))).toEqual(new Set([48]));
  expect(new Set(geometry.map((g) => g.priceX)).size).toBe(1);
  for (const g of geometry) {
    expect(g.chgRight).toBeCloseTo(g.timeRight, 0);
    expect(g.spark.x - g.chgRight).toBeCloseTo(8, 0);
    expect(g.spark.width).toBe(72);
    expect(g.spark.height).toBe(40);
  }
});

test("a page opened 3 s later shows the same session baseline as the first, over REST and in the row", async ({
  page,
  context,
  request,
}) => {
  await page.goto("/");
  const baseline = /^Change since the backend session began \(baseline [\d,]+\.\d{2}\)$/;
  await expect(change(page, "AAPL")).toHaveAttribute("title", baseline, { timeout: 15000 });
  const first = await change(page, "AAPL").getAttribute("title");
  const before = (await (await request.get("/api/watchlist")).json()).items;

  await page.waitForTimeout(3000);
  const second = await context.newPage();
  await second.goto("/");
  await expect(second.getByTestId("row-change-AAPL")).toHaveAttribute("title", baseline, {
    timeout: 15000,
  });
  expect(await second.getByTestId("row-change-AAPL").getAttribute("title")).toBe(first);

  const after = (await (await request.get("/api/watchlist")).json()).items;
  expect(after.map((i: WatchlistItem) => i.ticker)).toEqual(TEN);
  expect(after.map((i: WatchlistItem) => i.session_baseline)).toEqual(
    before.map((i: WatchlistItem) => i.session_baseline),
  );
  expect(after.map((i: WatchlistItem) => i.session_id)).toEqual(
    before.map((i: WatchlistItem) => i.session_id),
  );
  expect(after.every((i: WatchlistItem) => i.session_baseline !== null)).toBe(true);
});
