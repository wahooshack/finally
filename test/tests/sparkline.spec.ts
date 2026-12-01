import { expect, test, type Page } from "@playwright/test";
import type { Quote, QuoteFrame, QuoteStatus } from "../../frontend/lib/types";
import { installFakeServer } from "./fake-server";
import { emit, TEN } from "./fake-stream";

const SESSION = "00000000-0000-4000-8000-000000000000";
const FEED = { feed_status: "healthy", market_mode: "simulator", session_id: SESSION, state_version: 0, chat_revision: 0 };
const TOKENS = [
  "--color-primary",
  "--color-muted",
  "--color-panel",
  "--color-raised",
  "--color-line",
  "--color-line-subtle",
  "--color-chart-fill-top",
  "--color-chart-fill-bottom",
  "--font-mono",
];

const row = (page: Page, ticker: string) => page.getByTestId(`watchlist-row-${ticker}`);
const spark = (page: Page, ticker: string) => page.getByTestId(`row-sparkline-${ticker}`);
const rows = (page: Page) => page.locator('[data-testid^="watchlist-row-"]');

/** A streamed entry for the ticker; its source time is the numeric `timestamp`, in whole or fractional seconds. */
function tick(
  ticker: string,
  price: number | null,
  timestamp: number,
  overrides: Partial<Quote> = {},
): QuoteFrame[string] {
  const now = new Date().toISOString();
  return {
    ticker,
    price,
    timestamp,
    quoted_at: now,
    fetched_at: now,
    status: "fresh",
    session_id: SESSION,
    session_baseline: null,
    session_change_percent: null,
    previous_price: null,
    change: null,
    change_percent: null,
    direction: null,
    ...overrides,
  };
}

function frame(...entries: QuoteFrame[string][]): QuoteFrame {
  return Object.fromEntries(entries.map((entry) => [entry.ticker, entry]));
}

async function open(page: Page, tickers: string[]) {
  const server = await installFakeServer(page, tickers);
  await page.goto("/");
  await expect(rows(page)).toHaveCount(tickers.length);
  return server;
}

const send = (page: Page, ...entries: QuoteFrame[string][]) => emit(page, "message", frame(...entries));

/** How the line of a sparkline is painted: the pixels drawn and their mean blue-minus-red, or null when nothing is drawn. */
async function paint(page: Page, ticker: string) {
  return spark(page, ticker).evaluate((el) => {
    let drawn = 0;
    let bluish = 0;
    for (const canvas of el.querySelectorAll("canvas")) {
      const context = canvas.getContext("2d")!;
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 60) continue;
        drawn += 1;
        bluish += data[i + 2] - data[i];
      }
    }
    return drawn === 0 ? null : { drawn, bluish: bluish / drawn };
  });
}

const BLUE = 100;

test.describe("fake stream", () => {
  test("the slot is reserved and empty, then the count grows with every new second", async ({ page }) => {
    await open(page, ["AAPL"]);
    const box = (await spark(page, "AAPL").boundingBox())!;
    expect([box.width, box.height]).toEqual([72, 40]);
    await expect(spark(page, "AAPL")).toHaveAttribute("data-point-count", "0");
    expect(await paint(page, "AAPL")).toBeNull();

    await send(page, tick("AAPL", 190, 100));
    await expect(spark(page, "AAPL")).toHaveAttribute("data-point-count", "1");
    expect(await paint(page, "AAPL")).toBeNull();

    await send(page, tick("AAPL", 191, 101));
    await expect(spark(page, "AAPL")).toHaveAttribute("data-point-count", "2");
    await expect.poll(async () => (await paint(page, "AAPL"))?.bluish ?? 0).toBeGreaterThan(BLUE);

    await send(page, tick("AAPL", 192, 102));
    await expect(spark(page, "AAPL")).toHaveAttribute("data-point-count", "3");
  });

  test("the same second, an older time and a missing price add no point and raise no error", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await open(page, ["AAPL"]);
    await send(page, tick("AAPL", 190, 100));
    await send(page, tick("AAPL", 191, 101));
    await send(page, tick("AAPL", 192, 102));
    await expect(spark(page, "AAPL")).toHaveAttribute("data-point-count", "3");

    await send(page, tick("AAPL", 193, 102.4));
    await send(page, tick("AAPL", 150, 50));
    await send(page, tick("AAPL", null, 103));
    await send(page, tick("AAPL", 194, 104));
    await expect(spark(page, "AAPL")).toHaveAttribute("data-point-count", "4");
    expect(errors).toEqual([]);
  });

  test("a stale frame mutes the line and keeps the count", async ({ page }) => {
    await open(page, ["AAPL"]);
    await send(page, tick("AAPL", 190, 100));
    await send(page, tick("AAPL", 191, 101));
    await expect(spark(page, "AAPL")).toHaveAttribute("data-status", "fresh");
    await expect.poll(async () => (await paint(page, "AAPL"))?.bluish ?? 0).toBeGreaterThan(BLUE);

    const stale: QuoteStatus = "stale";
    await send(page, tick("AAPL", 191, 101, { status: stale }));
    await expect(spark(page, "AAPL")).toHaveAttribute("data-status", "stale");
    await expect(spark(page, "AAPL")).toHaveAttribute("data-point-count", "2");
    await expect.poll(async () => paint(page, "AAPL").then((p) => p !== null && p.bluish < BLUE)).toBe(true);
  });

  test("an undisplayed ticker and an entry of another session add nothing", async ({ page }) => {
    await open(page, ["AAPL", "MSFT"]);
    await emit(page, "feed_status", FEED);
    await send(page, tick("AAPL", 190, 100));
    await expect(spark(page, "AAPL")).toHaveAttribute("data-point-count", "1");

    await send(page, tick("AAPL", 191, 101, { session_id: "another-session" }), tick("TSLA", 250, 101));
    await send(page, tick("MSFT", 400, 101));
    await expect(spark(page, "MSFT")).toHaveAttribute("data-point-count", "1");
    await expect(spark(page, "AAPL")).toHaveAttribute("data-point-count", "1");

    await send(page, tick("AAPL", 192, 102));
    await expect(spark(page, "AAPL")).toHaveAttribute("data-point-count", "2");
  });

  test("a ticker added later starts empty although its frames came before", async ({ page }) => {
    await open(page, ["AAPL"]);
    await send(page, tick("TSLA", 250, 100), tick("TSLA", 251, 101));
    await send(page, tick("TSLA", 252, 102));

    await page.getByTestId("watchlist-add-input").fill("TSLA");
    await page.getByTestId("watchlist-add-input").press("Enter");
    await expect(row(page, "TSLA")).toBeVisible();
    await expect(spark(page, "TSLA")).toHaveAttribute("data-point-count", "0");

    await send(page, tick("TSLA", 253, 103));
    await expect(spark(page, "TSLA")).toHaveAttribute("data-point-count", "1");
  });

  test("removing and re-adding a ticker starts at 0", async ({ page }) => {
    await open(page, ["AAPL", "MSFT"]);
    await send(page, tick("MSFT", 400, 100));
    await send(page, tick("MSFT", 401, 101));
    await expect(spark(page, "MSFT")).toHaveAttribute("data-point-count", "2");

    await row(page, "MSFT").hover();
    await page.getByTestId("row-remove-MSFT").click();
    await expect(row(page, "MSFT")).toHaveCount(0);

    await page.getByTestId("watchlist-add-input").fill("MSFT");
    await page.getByTestId("watchlist-add-input").press("Enter");
    await expect(row(page, "MSFT")).toBeVisible();
    await expect(spark(page, "MSFT")).toHaveAttribute("data-point-count", "0");
  });

  test("every chart token reads as a non-empty string", async ({ page }) => {
    await open(page, ["AAPL"]);
    const values = await page.evaluate(
      (names) => names.map((name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()),
      TOKENS,
    );
    values.forEach((value, i) => expect(value, TOKENS[i]).not.toBe(""));
  });

  test("ten rows stay 48px with a sparkline each and the list still fits at 1024 x 768", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await open(page, TEN);
    await send(page, ...TEN.map((ticker, i) => tick(ticker, 100 + i, 100)));
    await send(page, ...TEN.map((ticker, i) => tick(ticker, 101 + i, 101)));
    for (const ticker of TEN) await expect(spark(page, ticker)).toHaveAttribute("data-point-count", "2");

    const heights = await rows(page).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(heights).toEqual(Array(10).fill(48));
    const fits = await page.getByTestId("watchlist-list").evaluate((el) => el.scrollHeight <= el.clientHeight);
    expect(fits).toBe(true);
  });
});

test.describe("real backend", () => {
  test("all ten rows reach three points, then gain at least eight in 10 s, and long tasks are measured", async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/");
    await expect(rows(page)).toHaveCount(TEN.length);

    const counts = () =>
      Promise.all(TEN.map(async (t) => Number(await spark(page, t).getAttribute("data-point-count"))));
    await expect.poll(async () => Math.min(...(await counts())), { timeout: 15_000 }).toBeGreaterThanOrEqual(3);

    const before = await counts();
    await page.evaluate(() => {
      const w = window as unknown as { __long: number[] };
      w.__long = [];
      new PerformanceObserver((list) => list.getEntries().forEach((e) => w.__long.push(e.duration))).observe({
        type: "longtask",
      });
    });
    await page.waitForTimeout(10_000);
    const after = await counts();
    const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
    const total = long.reduce((sum, d) => sum + d, 0);
    console.log(
      `long tasks in 10 s: ${long.length}, total ${total.toFixed(0)} ms, longest ${Math.max(0, ...long).toFixed(0)} ms`,
    );

    after.forEach((n, i) => expect(n - before[i], TEN[i]).toBeGreaterThanOrEqual(8));
    expect(errors).toEqual([]);
  });
});
