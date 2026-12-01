import { expect, test, type Page } from "@playwright/test";
import type { FeedEvent, QuoteFrame, WatchlistItem } from "../../frontend/lib/types";
import { closeStream, emit, installFakeStream, quote, sourceCounts, TEN } from "./fake-stream";

const T0 = "2026-11-16T15:00:00.000Z";
const ACCENT = "rgb(236, 173, 10)";
const DOWN = "rgb(248, 81, 73)";
const RECONNECTING = "Reconnecting. Showing last received prices.";
const DISCONNECTED = "Disconnected from the backend. Showing last received prices. Retrying.";

const connection = (page: Page) => page.getByTestId("connection-status");
const feed = (page: Page) => page.getByTestId("feed-status");
const age = (page: Page) => page.getByTestId("source-age");
const banner = (page: Page) => page.getByTestId("watchlist-banner");

function fresh(ticker: string, value: number, overrides: Partial<WatchlistItem> = {}) {
  return quote(ticker, { price: value, quoted_at: T0, fetched_at: T0, status: "fresh", ...overrides });
}

function frame(...items: WatchlistItem[]): QuoteFrame {
  return Object.fromEntries(items.map((item) => [item.ticker, { ...item, timestamp: 1 }]));
}

function feedEvent(overrides: Partial<FeedEvent> = {}): FeedEvent {
  return {
    feed_status: "healthy",
    market_mode: "simulator",
    session_id: "00000000-0000-4000-8000-000000000000",
    state_version: 0,
    chat_revision: 0,
    ...overrides,
  };
}

/** Open the page on a fake clock paused one second after T0; the stream stays connecting. */
async function open(page: Page, items: WatchlistItem[] = TEN.map((t) => quote(t))) {
  await page.clock.install({ time: new Date(Date.parse(T0) - 9000) }); // nine seconds early: a slow load cannot pass the pause
  await installFakeStream(page, items);
  await page.goto("/");
  await expect(page.getByTestId(`watchlist-row-${items[0].ticker}`)).toBeVisible();
  await page.clock.pauseAt(new Date(Date.parse(T0) + 1000));
}

async function connect(page: Page, event: FeedEvent = feedEvent()) {
  await emit(page, "open");
  await emit(page, "feed_status", event);
}

test("before the first open the connection is Connecting, the feed Unknown and no banner shows", async ({
  page,
}) => {
  await open(page);
  await expect(connection(page)).toHaveText("Connecting");
  await expect(feed(page)).toHaveText("Unknown");
  await expect(age(page)).toHaveText("--");
  await expect(banner(page)).toHaveCount(0);
});

test("open and feed_status show Connected, Healthy and Simulator", async ({ page }) => {
  await open(page);
  await connect(page);
  await expect(connection(page)).toHaveText("Connected");
  await expect(feed(page)).toHaveText("Healthy Simulator");
  await expect(banner(page)).toHaveCount(0);
});

test("a connection without a feed_status event shows the feed as Unknown", async ({ page }) => {
  await open(page);
  await emit(page, "open");
  await expect(connection(page)).toHaveText("Connected");
  await expect(feed(page)).toHaveText("Unknown");
});

test("feed words follow the event and the mode word follows market_mode", async ({ page }) => {
  await open(page);
  await connect(page, feedEvent({ feed_status: "degraded" }));
  await expect(feed(page)).toHaveText("Degraded Simulator");
  await emit(page, "feed_status", feedEvent({ feed_status: "starting", market_mode: "massive" }));
  await expect(feed(page)).toHaveText("Starting Massive");
});

test("connection and feed are separate polite live regions with a shape and a word", async ({
  page,
}) => {
  await open(page);
  await connect(page);
  for (const segment of [connection(page), feed(page)]) {
    await expect(segment).toHaveAttribute("role", "status");
    await expect(segment.locator('svg[aria-hidden="true"]')).toHaveCount(1);
  }
  await expect(age(page)).not.toHaveAttribute("role", /.*/);
  await expect(page.locator("header").getByText("Connection", { exact: true })).toBeVisible();
  await expect(page.locator("header").getByText("Feed", { exact: true })).toBeVisible();
  await expect(page.locator("header").getByText("Source age", { exact: true })).toBeVisible();
});

test("an error after Connected shows Reconnecting, Unknown and the first banner message", async ({
  page,
}) => {
  await open(page);
  await connect(page);
  await emit(page, "error");

  await expect(connection(page)).toHaveText("Reconnecting");
  await expect(feed(page)).toHaveText("Unknown");
  await expect(banner(page)).toHaveText(RECONNECTING);
  expect(await banner(page).evaluate((el) => getComputedStyle(el).borderLeftColor)).toBe(ACCENT);
});

test("errors every second never restart the limit: Reconnecting until 15 s, Disconnected within one tick after", async ({
  page,
}) => {
  await open(page);
  await connect(page);
  await emit(page, "error");
  for (let second = 1; second <= 14; second++) {
    await page.clock.runFor(1000);
    await emit(page, "error");
  }
  await page.clock.runFor(999);
  await expect(connection(page)).toHaveText("Reconnecting");
  await expect(banner(page)).toHaveText(RECONNECTING);

  // The shared one-second tick has an arbitrary phase, so the state flips on the first tick at or
  // after 15 s: one tick always falls in the next 1001 ms.
  await page.clock.runFor(1001);
  await expect(connection(page)).toHaveText("Disconnected");
  await expect(feed(page)).toHaveText("Unknown");
  await expect(banner(page)).toHaveText(DISCONNECTED);
  expect(await banner(page).evaluate((el) => getComputedStyle(el).borderLeftColor)).toBe(DOWN);
});

test("with the backend down from page load the connection reaches Disconnected within one tick after 15 s", async ({
  page,
}) => {
  await open(page);
  for (let second = 0; second < 14; second++) {
    await emit(page, "error");
    await page.clock.runFor(1000);
  }
  await emit(page, "error");
  await page.clock.runFor(999);
  await expect(connection(page)).toHaveText("Connecting");
  await page.clock.runFor(1001);
  await expect(connection(page)).toHaveText("Disconnected");
});

test("an open recovers to Connected without a new document and clears the banner", async ({
  page,
}) => {
  await open(page);
  await connect(page);
  await page.evaluate(() => ((window as any).__marker = "same document"));
  await emit(page, "error");
  await page.clock.runFor(16_000);
  await expect(connection(page)).toHaveText("Disconnected");

  await emit(page, "open");
  await expect(connection(page)).toHaveText("Connected");
  await expect(banner(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__marker)).toBe("same document");
});

test("an open before 15 s cancels the limit for good", async ({ page }) => {
  await open(page);
  await connect(page);
  await emit(page, "error");
  await page.clock.runFor(10_000);
  await emit(page, "open");
  await page.clock.runFor(20_000);
  await expect(connection(page)).toHaveText("Connected");
});

test("the feed reads Unknown while not Connected even though an older event is held", async ({
  page,
}) => {
  await open(page);
  await connect(page);
  await expect(feed(page)).toHaveText("Healthy Simulator");
  await emit(page, "error");
  await expect(feed(page)).toHaveText("Unknown");
  await page.clock.runFor(16_000);
  await expect(feed(page)).toHaveText("Unknown");

  await emit(page, "open");
  await expect(connection(page)).toHaveText("Connected");
  await expect(feed(page)).toHaveText("Unknown");

  await emit(page, "feed_status", feedEvent({ feed_status: "starting" }));
  await expect(feed(page)).toHaveText("Starting Simulator");
});

test("a CLOSED stream opens a new source after 1 s, 2 s and 4 s and starts over after an open", async ({
  page,
}) => {
  await open(page);
  await connect(page);
  expect(await sourceCounts(page)).toEqual({ created: 1, live: 1 });

  await closeStream(page);
  await expect(connection(page)).toHaveText("Disconnected");
  await page.clock.runFor(999);
  expect(await sourceCounts(page)).toEqual({ created: 1, live: 0 });
  await page.clock.runFor(1);
  expect(await sourceCounts(page)).toEqual({ created: 2, live: 1 });

  await closeStream(page);
  await page.clock.runFor(1999);
  expect((await sourceCounts(page)).created).toBe(2);
  await page.clock.runFor(1);
  expect(await sourceCounts(page)).toEqual({ created: 3, live: 1 });

  await closeStream(page);
  await page.clock.runFor(3999);
  expect((await sourceCounts(page)).created).toBe(3);
  await page.clock.runFor(1);
  expect(await sourceCounts(page)).toEqual({ created: 4, live: 1 });

  await emit(page, "open");
  await expect(connection(page)).toHaveText("Connected");
  await closeStream(page);
  await page.clock.runFor(1000);
  expect(await sourceCounts(page)).toEqual({ created: 5, live: 1 });
});

test("exactly one live EventSource exists after load", async ({ page }) => {
  await open(page);
  expect(await sourceCounts(page)).toEqual({ created: 1, live: 1 });
});

test("source age is -- without quotes, then counts from the oldest listed quote", async ({
  page,
}) => {
  await open(page, [quote("AAPL"), quote("GOOGL"), quote("MSFT")]);
  await connect(page);
  await expect(age(page)).toHaveText("--");

  const old = "2026-11-16T14:55:00.000Z";
  await emit(
    page,
    "message",
    frame(
      fresh("AAPL", 190.5),
      fresh("GOOGL", 100, { quoted_at: old }),
      fresh("ZZZZ", 1, { quoted_at: "2026-11-01T00:00:00.000Z" }),
    ),
  );
  await page.clock.runFor(1000);
  await expect(age(page)).toHaveText("5m");
  await expect(page.locator("header")).toContainText("Source age");
});

test("source age grows from 0s to 1m on the advanced clock and keeps counting while disconnected", async ({
  page,
}) => {
  await open(page, [quote("AAPL")]);
  await connect(page);
  await emit(page, "message", frame(fresh("AAPL", 190.5)));
  await page.clock.runFor(1000);
  await expect(age(page)).toHaveText(/^[0-2]s$/);

  await page.clock.runFor(30_000);
  await expect(age(page)).toHaveText(/^3[0-3]s$/);
  await page.clock.runFor(30_000);
  await expect(age(page)).toHaveText("1m");

  await emit(page, "error");
  await page.clock.runFor(16_000);
  await expect(connection(page)).toHaveText("Disconnected");
  await page.clock.runFor(120_000);
  await expect(age(page)).toHaveText("3m");
});

test("a fresh row ages to Stale while disconnected, keeps its price and does not flash", async ({
  page,
}) => {
  await open(page, [fresh("AAPL", 190.5)]);
  await connect(page);
  await emit(page, "error");
  await page.clock.runFor(16_000);
  await expect(connection(page)).toHaveText("Disconnected");
  await expect(page.getByTestId("row-status-AAPL")).toHaveText("Fresh");

  await page.clock.runFor(50_000);
  await expect(page.getByTestId("row-status-AAPL")).toHaveText("Stale");
  await expect(page.getByTestId("price-AAPL")).toHaveText("190.50");
  await expect(page.getByTestId("price-AAPL")).not.toHaveAttribute("data-flash");
});

async function expectHeaderOneLine(page: Page) {
  const header = page.locator("header");
  expect((await header.boundingBox())!.height).toBe(40);
  const result = await header.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const children = [...el.children].map((child) => child.getBoundingClientRect());
    const visible = children.filter((r) => r.width > 0).sort((a, b) => a.left - b.left);
    const overlaps = visible.some((r, i) => i > 0 && r.left < visible[i - 1].right);
    const outside = visible.some((r) => r.top < box.top || r.bottom > box.bottom || r.right > box.right);
    const clipped = [el, ...el.querySelectorAll("*")].some(
      (node) => node instanceof HTMLElement && node.scrollWidth > node.clientWidth,
    );
    const wrapped = [...el.querySelectorAll("span")].some((node) => node.getBoundingClientRect().height > 24);
    return { overlaps, outside, clipped, wrapped };
  });
  expect(result).toEqual({ overlaps: false, outside: false, clipped: false, wrapped: false });
  for (const id of ["header-total", "header-cash", "connection-status", "feed-status", "source-age"]) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
}

test("1024 x 768 with Reconnecting and Unknown the 40px header stays on one line", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, TEN.map((t) => fresh(t, 100)));
  await connect(page);
  await emit(page, "error");
  await expect(connection(page)).toHaveText("Reconnecting");
  await expect(feed(page)).toHaveText("Unknown");
  await expectHeaderOneLine(page);
});

test("1024 x 768 with Connected, Degraded and Simulator the 40px header stays on one line", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, TEN.map((t) => fresh(t, 100)));
  await connect(page, feedEvent({ feed_status: "degraded" }));
  await expect(feed(page)).toHaveText("Degraded Simulator");
  await expectHeaderOneLine(page);
});

test("1024 x 768 the banner is 48px with both messages unclipped and all ten rows stay in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, TEN.map((t) => fresh(t, 100)));
  await connect(page);

  const panel = (await page.getByRole("region", { name: "Watchlist", exact: true }).boundingBox())!;
  for (const [word, message] of [
    ["Reconnecting", RECONNECTING],
    ["Disconnected", DISCONNECTED],
  ]) {
    if (word === "Reconnecting") await emit(page, "error");
    else await page.clock.runFor(16_000);
    await expect(connection(page)).toHaveText(word);
    await expect(banner(page)).toHaveText(message);

    const box = (await banner(page).boundingBox())!;
    expect(box.height).toBe(48);
    expect(box.y - panel.y).toBe(29);
    const lines = await banner(page).evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return {
        clipped: el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth,
        lines: Math.round(range.getBoundingClientRect().height / 20),
      };
    });
    expect(lines.clipped).toBe(false);
    expect(lines.lines).toBeLessThanOrEqual(2);

    const list = page.getByTestId("watchlist-list");
    const listBox = (await list.boundingBox())!;
    expect(await list.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    for (const ticker of TEN) {
      const row = (await page.getByTestId(`watchlist-row-${ticker}`).boundingBox())!;
      expect(row.y).toBeGreaterThanOrEqual(listBox.y);
      expect(row.y + row.height).toBeLessThanOrEqual(listBox.y + listBox.height);
    }
  }
});
