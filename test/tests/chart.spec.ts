import { expect, test, type Page } from "@playwright/test";
import type { FeedEvent, Quote, QuoteFrame } from "../../frontend/lib/types";
import { installFakeServer } from "./fake-server";
import { emit } from "./fake-stream";

const SESSION = "00000000-0000-4000-8000-000000000000";
const T0 = "2026-11-16T15:00:00.000Z";
/** The fake clock is paused here, ten seconds after install, so a slow page load never passes it. */
const NOW = "2026-11-16T15:00:10.000Z";
const NOW_SECONDS = Date.parse(NOW) / 1000;
const MUTED = "rgb(139, 148, 158)";
const TEXT = "rgb(230, 237, 243)";
const ACCENT = "rgb(236, 173, 10)";
const TRANSPARENT = "rgba(0, 0, 0, 0)";
const FEED: FeedEvent = {
  feed_status: "healthy",
  market_mode: "simulator",
  session_id: SESSION,
  state_version: 0,
  chat_revision: 0,
};

const row = (page: Page, ticker: string) => page.getByTestId(`watchlist-row-${ticker}`);
const rows = (page: Page) => page.locator('[data-testid^="watchlist-row-"]');
const id = (page: Page, testId: string) => page.getByTestId(testId);
const color = (page: Page, testId: string) => id(page, testId).evaluate((el) => getComputedStyle(el).color);

/** A streamed entry whose source time is `timestamp` (Unix seconds) and `quoted_at` (RFC 3339). */
function entry(
  ticker: string,
  price: number | null,
  overrides: Partial<Quote> & { timestamp?: number } = {},
): QuoteFrame[string] {
  return {
    ticker,
    price,
    timestamp: NOW_SECONDS,
    quoted_at: NOW,
    fetched_at: NOW,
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

const send = (page: Page, ...entries: QuoteFrame[string][]) =>
  emit(page, "message", Object.fromEntries(entries.map((e) => [e.ticker, e])));

/** Open the page on a fake clock paused ten seconds after T0; the stream stays connecting until `connect`. */
async function openClocked(page: Page, tickers: string[]) {
  await page.clock.install({ time: new Date(T0) });
  const server = await installFakeServer(page, tickers);
  await page.goto("/");
  if (tickers.length > 0) await expect(row(page, tickers[0])).toBeVisible();
  await page.clock.pauseAt(new Date(NOW));
  return server;
}

async function connect(page: Page) {
  await emit(page, "open");
  await emit(page, "feed_status", FEED);
}

test.describe("chart header", () => {
  test("no selection shows a muted -- and nothing else", async ({ page }) => {
    await openClocked(page, []);
    await expect(page.getByText("No tickers on the watchlist", { exact: true })).toBeVisible();
    await expect(id(page, "chart-header")).toHaveText("--");
    for (const testId of ["chart-ticker", "chart-price", "chart-change", "chart-status", "chart-age", "chart-connection"]) {
      await expect(id(page, testId)).toHaveCount(0);
    }
    expect(await id(page, "chart-header").locator("span").evaluate((el) => getComputedStyle(el).color)).toBe(MUTED);
  });

  test("a selected ticker without a quote shows Waiting, -- and Unavailable", async ({ page }) => {
    await openClocked(page, ["AAPL", "MSFT"]);
    await expect(id(page, "chart-ticker")).toHaveText("AAPL");
    await expect(id(page, "chart-price")).toHaveText("Waiting");
    await expect(id(page, "chart-change")).toHaveText("--");
    await expect(id(page, "chart-status")).toHaveText("Unavailable");
    await expect(id(page, "chart-age")).toHaveCount(0);
    await expect(id(page, "chart-connection")).toHaveCount(0);
    expect(await color(page, "chart-price")).toBe(MUTED);
  });

  test("a fresh quote shows price, session change and Fresh", async ({ page }) => {
    await openClocked(page, ["AAPL", "MSFT"]);
    await connect(page);
    await send(page, entry("AAPL", 190.5, { session_change_percent: 1.5, session_baseline: 187.7 }));
    await expect(id(page, "chart-price")).toHaveText("190.50");
    await expect(id(page, "chart-change")).toHaveText("+1.50%");
    await expect(id(page, "chart-status")).toHaveText("Fresh");
    await expect(id(page, "chart-age")).toHaveCount(0);
    expect(await color(page, "chart-price")).toBe(TEXT);
    expect(await id(page, "chart-price").evaluate((el) => getComputedStyle(el).fontSize)).toBe("20px");
    expect(await id(page, "chart-ticker").evaluate((el) => getComputedStyle(el).fontSize)).toBe("14px");
  });

  test("a stale quote mutes price and change and shows its age", async ({ page }) => {
    await openClocked(page, ["AAPL", "MSFT"]);
    await connect(page);
    const sevenMinutesAgo = new Date(Date.parse(NOW) - 7 * 60_000).toISOString();
    await send(
      page,
      entry("AAPL", 190.5, {
        status: "stale",
        quoted_at: sevenMinutesAgo,
        timestamp: NOW_SECONDS - 420,
        session_change_percent: 1.5,
      }),
    );
    await expect(id(page, "chart-status")).toHaveText("Stale");
    await expect(id(page, "chart-age")).toHaveText("Quote 7m old");
    expect(await color(page, "chart-price")).toBe(MUTED);
    expect(await color(page, "chart-change")).toBe(MUTED);
    expect(await color(page, "chart-status")).toBe(ACCENT);
    expect(await color(page, "chart-age")).toBe(MUTED);
  });

  test("a fresh quote turns Stale after 60 s without a message", async ({ page }) => {
    await openClocked(page, ["AAPL"]);
    await connect(page);
    await send(page, entry("AAPL", 190.5, { session_change_percent: 1.5 }));
    await expect(id(page, "chart-status")).toHaveText("Fresh");

    await page.clock.runFor(61_000);
    await expect(id(page, "chart-status")).toHaveText("Stale");
    await expect(id(page, "chart-age")).toHaveText("Quote 1m old");
    expect(await color(page, "chart-price")).toBe(MUTED);
  });

  test("clicking another row switches ticker, price, change and status", async ({ page }) => {
    await openClocked(page, ["AAPL", "MSFT"]);
    await connect(page);
    await send(
      page,
      entry("AAPL", 190.5, { session_change_percent: 1.5 }),
      entry("MSFT", 400.25, { session_change_percent: -0.45, status: "stale", quoted_at: T0 }),
    );
    await expect(id(page, "chart-ticker")).toHaveText("AAPL");
    await expect(id(page, "chart-status")).toHaveText("Fresh");

    await id(page, "row-select-MSFT").click();
    await expect(id(page, "chart-ticker")).toHaveText("MSFT");
    await expect(id(page, "chart-price")).toHaveText("400.25");
    await expect(id(page, "chart-change")).toHaveText("-0.45%");
    await expect(id(page, "chart-status")).toHaveText("Stale");

    await id(page, "row-select-AAPL").click();
    await expect(id(page, "chart-ticker")).toHaveText("AAPL");
    await expect(id(page, "chart-price")).toHaveText("190.50");
    await expect(id(page, "chart-change")).toHaveText("+1.50%");
    await expect(id(page, "chart-status")).toHaveText("Fresh");
  });

  test("the header price does not flash when the price changes", async ({ page }) => {
    await openClocked(page, ["AAPL"]);
    await connect(page);
    await send(page, entry("AAPL", 190.5));
    await expect(id(page, "chart-price")).toHaveText("190.50");
    await send(page, entry("AAPL", 191.25, { timestamp: NOW_SECONDS + 1 }));
    await expect(id(page, "chart-price")).toHaveText("191.25");
    await expect(page.getByTestId("price-AAPL")).toHaveAttribute("data-flash", "up");
    await expect(id(page, "chart-price")).not.toHaveAttribute("data-flash", /.*/);
    expect(await id(page, "chart-price").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(TRANSPARENT);
  });

  test("Reconnecting and Disconnected show only in those states and the last values stay", async ({ page }) => {
    await openClocked(page, ["AAPL"]);
    await expect(id(page, "chart-connection")).toHaveCount(0);
    await connect(page);
    await send(page, entry("AAPL", 190.5, { session_change_percent: 1.5 }));
    await expect(id(page, "chart-status")).toHaveText("Fresh");
    await expect(id(page, "chart-connection")).toHaveCount(0);

    await emit(page, "error");
    await expect(id(page, "chart-connection")).toHaveText("Reconnecting");
    await expect(id(page, "chart-price")).toHaveText("190.50");
    await expect(id(page, "chart-change")).toHaveText("+1.50%");
    await expect(id(page, "chart-status")).toHaveText("Fresh");

    await page.clock.runFor(15_000);
    await expect(id(page, "chart-connection")).toHaveText("Disconnected");
    await expect(id(page, "chart-price")).toHaveText("190.50");

    await emit(page, "open");
    await expect(id(page, "chart-connection")).toHaveCount(0);
  });

  test("backstop at 1024 x 768: ABCDEFGHIJ, a stale quote and Reconnecting stay on one 32px line", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await openClocked(page, ["ABCDEFGHIJ"]);
    await connect(page);
    await send(
      page,
      entry("ABCDEFGHIJ", 1234.56, {
        status: "stale",
        quoted_at: T0,
        timestamp: Date.parse(T0) / 1000,
        session_change_percent: -100,
      }),
    );
    await emit(page, "error");
    await expect(id(page, "chart-connection")).toHaveText("Reconnecting");
    await expect(id(page, "chart-status")).toHaveText("Stale");
    await expect(id(page, "chart-age")).toHaveText("Quote 10s old");
    await expect(id(page, "chart-price")).toHaveText("1,234.56");
    await expect(id(page, "chart-change")).toHaveText("-100.0%");

    const header = (await id(page, "chart-header").boundingBox())!;
    expect(header.height).toBe(32);
    const boxes = [];
    for (const testId of ["chart-ticker", "chart-price", "chart-change", "chart-connection", "chart-status", "chart-age"]) {
      boxes.push({ testId, box: (await id(page, testId).boundingBox())! });
    }
    boxes.sort((a, b) => a.box.x - b.box.x);
    expect(boxes.map((b) => b.testId)).toEqual([
      "chart-ticker",
      "chart-price",
      "chart-change",
      "chart-connection",
      "chart-status",
      "chart-age",
    ]);
    boxes.forEach(({ testId, box }, i) => {
      expect(box.y, testId).toBeGreaterThanOrEqual(header.y);
      expect(box.y + box.height, testId).toBeLessThanOrEqual(header.y + header.height);
      if (i > 0) expect(box.x, testId).toBeGreaterThanOrEqual(boxes[i - 1].box.x + boxes[i - 1].box.width);
    });
    const last = boxes.at(-1)!.box;
    expect(last.x + last.width).toBeLessThanOrEqual(header.x + header.width);
    expect(await id(page, "chart-header").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await id(page, "chart-ticker").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
});
