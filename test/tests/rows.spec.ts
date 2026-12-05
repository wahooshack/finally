import { expect, test, type Page } from "@playwright/test";
import type { QuoteFrame, WatchlistItem } from "../../frontend/lib/types";
import { emit, installFakeStream, quote, TEN } from "./fake-stream";

const T0 = "2026-11-16T15:00:00.000Z";
const TIME = /^\d{2}:\d{2}:\d{2}$/;
const TRANSPARENT = "rgba(0, 0, 0, 0)";
const MUTED = "rgb(139, 148, 158)";
const ACCENT = "rgb(236, 173, 10)";

const row = (page: Page, ticker: string) => page.getByTestId(`watchlist-row-${ticker}`);
const price = (page: Page, ticker: string) => page.getByTestId(`price-${ticker}`);
const status = (page: Page, ticker: string) => page.getByTestId(`row-status-${ticker}`);

function fresh(ticker: string, value: number, overrides: Partial<WatchlistItem> = {}) {
  return quote(ticker, { price: value, quoted_at: T0, fetched_at: T0, status: "fresh", ...overrides });
}

function stale(ticker: string, value: number) {
  return fresh(ticker, value, { status: "stale" });
}

function frame(...items: WatchlistItem[]): QuoteFrame {
  return Object.fromEntries(items.map((item) => [item.ticker, { ...item, timestamp: 1 }]));
}

/** Open the page on a fake clock paused one second after T0, so row ages are exact. */
async function open(page: Page, items: WatchlistItem[]) {
  await page.clock.install({ time: new Date(Date.parse(T0) - 9000) }); // nine seconds early: a slow load cannot pass the pause
  await installFakeStream(page, items);
  await page.goto("/");
  await expect(row(page, items[0].ticker)).toBeVisible();
  await page.clock.pauseAt(new Date(Date.parse(T0) + 1000));
}

const background = (page: Page, ticker: string) =>
  price(page, ticker).evaluate((el) => getComputedStyle(el).backgroundColor);

const color = (page: Page, ticker: string) =>
  price(page, ticker).evaluate((el) => getComputedStyle(el).color);

const tickOpacity = (page: Page, ticker: string, direction: "up" | "down") =>
  row(page, ticker)
    .locator(`.tick-${direction}`)
    .evaluate((el) => Number(getComputedStyle(el).opacity));

test("Loading watchlist shows while the list is held, then the ten rows", async ({ page }) => {
  await installFakeStream(page, TEN.map((t) => quote(t)));
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/watchlist", async (route) => {
    await gate;
    await route.fallback();
  });
  await page.goto("/");
  await expect(page.getByText("Loading watchlist", { exact: true })).toBeVisible();
  await expect(page.locator('[data-testid^="watchlist-row-"]')).toHaveCount(0);

  release();
  await expect(page.locator('[data-testid^="watchlist-row-"]')).toHaveCount(10);
  await expect(page.getByText("Loading watchlist", { exact: true })).toHaveCount(0);
});

test("a failed list load shows the retry line and recovers within 5 s without a reload", async ({
  page,
}) => {
  await installFakeStream(page, TEN.map((t) => quote(t)));
  let calls = 0;
  await page.route("**/api/watchlist", (route) =>
    ++calls === 1 ? route.fulfill({ status: 500, json: { detail: "down" } }) : route.fallback(),
  );
  await page.goto("/");
  await expect(
    page.getByText("Could not load the watchlist. Retrying.", { exact: true }),
  ).toBeVisible();

  await expect(page.locator('[data-testid^="watchlist-row-"]')).toHaveCount(10, { timeout: 5000 });
  expect(calls).toBe(2);
  await expect(page.getByText("Could not load the watchlist. Retrying.")).toHaveCount(0);
});

test("a loaded list with zero tickers shows the empty line", async ({ page }) => {
  await installFakeStream(page, []);
  await page.goto("/");
  await expect(page.getByText("No tickers on the watchlist", { exact: true })).toBeVisible();
  await expect(page.locator('[data-testid^="watchlist-row-"]')).toHaveCount(0);
});

test("ten rows are 48px and keep the API order", async ({ page }) => {
  await installFakeStream(page, TEN.map((t) => quote(t)));
  await page.goto("/");
  const rows = page.locator('[data-testid^="watchlist-row-"]');
  await expect(rows).toHaveCount(10);
  const heights = await rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(heights).toEqual(Array(10).fill(48));
  const order = await rows.evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-testid")!.replace("watchlist-row-", "")),
  );
  expect(order).toEqual(TEN);
});

test("waiting, fresh, stale and over-age rows coexist, each in its own state", async ({ page }) => {
  await open(page, [
    quote("AAPL"),
    fresh("GOOGL", 190.5),
    stale("MSFT", 400.25),
    fresh("AMZN", 10, { quoted_at: "2026-11-15T14:00:00.000Z" }),
  ]);

  await expect(price(page, "AAPL")).toHaveText("Waiting");
  await expect(status(page, "AAPL")).toHaveText("Unavailable");
  await expect(page.getByTestId("quote-time-AAPL")).toHaveText("--:--:--");
  expect(await tickOpacity(page, "AAPL", "up")).toBe(0);

  await expect(price(page, "GOOGL")).toHaveText("190.50");
  await expect(status(page, "GOOGL")).toHaveText("Fresh");
  await expect(page.getByTestId("quote-time-GOOGL")).toHaveText(TIME);
  await expect(page.getByTestId("quote-time-GOOGL")).toHaveAttribute(
    "title",
    `Source time ${T0}; received ${T0}`,
  );

  await expect(price(page, "MSFT")).toHaveText("400.25");
  await expect(status(page, "MSFT")).toHaveText("Stale");
  expect(await color(page, "MSFT")).toBe(MUTED);
  expect(await status(page, "MSFT").evaluate((el) => getComputedStyle(el).color)).toBe(ACCENT);

  await expect(status(page, "AMZN")).toHaveText("Stale");
});

test("each row names its price, session change, source time and status for screen readers", async ({
  page,
}) => {
  await open(page, [fresh("AAPL", 190.5)]);
  await expect(row(page, "AAPL")).toContainText("Price");
  await expect(row(page, "AAPL")).toContainText("Session change");
  await expect(row(page, "AAPL")).toContainText("Source time");
  await expect(row(page, "AAPL")).toContainText("Status");
  await expect(row(page, "AAPL").locator("svg")).toHaveCount(4);
  await expect(row(page, "AAPL").locator('svg:not([aria-hidden="true"])')).toHaveCount(0);
});

test("a fresh quote turns Stale after 60 s without any message", async ({ page }) => {
  await open(page, [fresh("AAPL", 190.5)]);
  await expect(status(page, "AAPL")).toHaveText("Fresh");
  expect(await color(page, "AAPL")).not.toBe(MUTED);

  await page.clock.runFor(61_000);
  await expect(status(page, "AAPL")).toHaveText("Stale");
  await expect(price(page, "AAPL")).toHaveText("190.50");
  expect(await color(page, "AAPL")).toBe(MUTED);
});

test("an uptick on a fresh quote flashes green with an up triangle and fades over 500 ms", async ({
  page,
}) => {
  await open(page, [fresh("AAPL", 190.5)]);
  await emit(page, "message", frame(fresh("AAPL", 190.6)));

  await expect(price(page, "AAPL")).toHaveText("190.60");
  await expect(price(page, "AAPL")).toHaveAttribute("data-flash", "up");
  expect(await background(page, "AAPL")).not.toBe(TRANSPARENT);
  expect(await tickOpacity(page, "AAPL", "up")).toBeGreaterThan(0);
  expect(await tickOpacity(page, "AAPL", "down")).toBe(0);

  await page.clock.runFor(500);
  await expect(price(page, "AAPL")).not.toHaveAttribute("data-flash");
  await expect.poll(() => background(page, "AAPL"), { timeout: 2000 }).toBe(TRANSPARENT);
  await expect.poll(() => tickOpacity(page, "AAPL", "up"), { timeout: 2000 }).toBe(0);
});

test("a downtick flashes red with a down triangle", async ({ page }) => {
  await open(page, [fresh("AAPL", 190.5)]);
  await emit(page, "message", frame(fresh("AAPL", 190.4)));

  await expect(price(page, "AAPL")).toHaveAttribute("data-flash", "down");
  expect(await tickOpacity(page, "AAPL", "down")).toBeGreaterThan(0);
  expect(await tickOpacity(page, "AAPL", "up")).toBe(0);

  await page.clock.runFor(500);
  await expect(price(page, "AAPL")).not.toHaveAttribute("data-flash");
});

test("a second tick inside 500 ms restarts the flash", async ({ page }) => {
  await open(page, [fresh("AAPL", 190.5)]);
  await emit(page, "message", frame(fresh("AAPL", 190.6)));
  await page.clock.runFor(300);
  await emit(page, "message", frame(fresh("AAPL", 190.4)));
  await page.clock.runFor(300);
  await expect(price(page, "AAPL")).toHaveAttribute("data-flash", "down");

  await page.clock.runFor(200);
  await expect(price(page, "AAPL")).not.toHaveAttribute("data-flash");
});

test("the first quote, an unchanged price and a stale quote do not flash", async ({ page }) => {
  await open(page, [quote("AAPL"), fresh("GOOGL", 100)]);

  await emit(page, "message", frame(fresh("AAPL", 190.5), fresh("GOOGL", 100)));
  await expect(price(page, "AAPL")).toHaveText("190.50");
  await expect(price(page, "AAPL")).not.toHaveAttribute("data-flash");
  await expect(price(page, "GOOGL")).not.toHaveAttribute("data-flash");

  await emit(page, "message", frame(fresh("AAPL", 190.5), stale("GOOGL", 101)));
  await expect(price(page, "GOOGL")).toHaveText("101.00");
  await expect(price(page, "GOOGL")).not.toHaveAttribute("data-flash");
  await expect(status(page, "GOOGL")).toHaveText("Stale");
});

test("with reduced motion the tint and triangle show for 500 ms and vanish without fading", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, [fresh("AAPL", 190.5)]);
  await emit(page, "message", frame(fresh("AAPL", 190.6)));

  await expect(price(page, "AAPL")).toHaveAttribute("data-flash", "up");
  expect(await background(page, "AAPL")).toBe("rgba(63, 185, 80, 0.28)");
  expect(await tickOpacity(page, "AAPL", "up")).toBe(1);

  await page.clock.runFor(500);
  await expect(price(page, "AAPL")).not.toHaveAttribute("data-flash");
  expect(await background(page, "AAPL")).toBe(TRANSPARENT);
  expect(await tickOpacity(page, "AAPL", "up")).toBe(0);
});

test("a 10-character ticker carries its full symbol in title and the price is never clipped", async ({
  page,
}) => {
  await open(page, [fresh("ABCDEFGHIJ", 123456789.12)]);
  const ticker = page.getByTestId("row-select-ABCDEFGHIJ");
  await expect(ticker).toHaveAttribute("title", "ABCDEFGHIJ");
  await expect(ticker).toContainText("ABCDEFGHIJ");
  await expect(price(page, "ABCDEFGHIJ")).toHaveText("123,456,789.12");

  const fits = await price(page, "ABCDEFGHIJ").evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(fits).toBe(true);
  const cell = (await price(page, "ABCDEFGHIJ").boundingBox())!;
  const outer = (await row(page, "ABCDEFGHIJ").boundingBox())!;
  expect(cell.x + cell.width).toBeLessThanOrEqual(outer.x + outer.width);
  expect(cell.height).toBeLessThanOrEqual(20);
});

test("30 rows scroll only the watchlist body", async ({ page }) => {
  const items = Array.from({ length: 30 }, (_, i) => quote(`T${i}`));
  await installFakeStream(page, items);
  await page.goto("/");
  const list = page.getByTestId("watchlist-list");
  await expect(row(page, "T0")).toBeVisible();

  const title = page.getByRole("heading", { name: "Watchlist" });
  const before = (await title.boundingBox())!;
  const scrolls = await list.evaluate((el) => el.scrollHeight > el.clientHeight);
  expect(scrolls).toBe(true);

  await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const after = (await title.boundingBox())!;
  expect(after.y).toBe(before.y);
  const page_ = await page.evaluate(() => ({
    scrollTop: document.documentElement.scrollTop,
    overflow: document.documentElement.scrollHeight > innerHeight,
  }));
  expect(page_).toEqual({ scrollTop: 0, overflow: false });
  await expect(row(page, "T29")).toBeInViewport();
});

test("one ticker stays a 48px row aligned to the top of the list", async ({ page }) => {
  await installFakeStream(page, [quote("AAPL")]);
  await page.goto("/");
  await expect(row(page, "AAPL")).toBeVisible();
  const first = (await row(page, "AAPL").boundingBox())!;
  const list = (await page.getByTestId("watchlist-list").boundingBox())!;
  expect(first.height).toBe(48);
  expect(first.y).toBe(list.y);
});
