import { expect, test, type Page } from "@playwright/test";
import type { FeedEvent, Quote, QuoteFrame } from "../../frontend/lib/types";
import { count, gate, installFakeServer, type FakeServer } from "./fake-server";
import { emit, quote, TEN } from "./fake-stream";

const OLD = "00000000-0000-4000-8000-000000000001";
const NEW = "00000000-0000-4000-8000-000000000002";
const THIRD = "00000000-0000-4000-8000-000000000003";
const T0 = "2026-11-16T15:00:00.000Z";
/** The fake clock is paused here, ten seconds after install, so a slow page load never passes it. */
const NOW = "2026-11-16T15:00:10.000Z";
const NOW_SECONDS = Date.parse(NOW) / 1000;
const SIMULATOR =
  "Backend restarted. Simulator prices were reset and charts cleared. Cash, holdings, trades and earlier history are kept.";
const MASSIVE =
  "Backend restarted. Quotes and charts were cleared and will refill. Cash, holdings, trades and earlier history are kept.";

const id = (page: Page, testId: string) => page.getByTestId(testId);
const notice = (page: Page) => id(page, "restart-notice");
const count0 = (page: Page, ticker: string) => id(page, `row-sparkline-${ticker}`);

function feedEvent(session: string, overrides: Partial<FeedEvent> = {}): FeedEvent {
  return {
    feed_status: "healthy",
    market_mode: "simulator",
    session_id: session,
    state_version: 1,
    chat_revision: 0,
    ...overrides,
  };
}

/** A streamed entry of `session` whose source time is `seconds` after NOW. */
function entry(ticker: string, price: number, session: string, seconds = 0): QuoteFrame[string] {
  const overrides: Partial<Quote> = { price, status: "fresh", session_id: session, quoted_at: NOW, fetched_at: NOW };
  return { ...quote(ticker, overrides), timestamp: NOW_SECONDS + seconds };
}

const send = (page: Page, ...entries: QuoteFrame[string][]) =>
  emit(page, "message", Object.fromEntries(entries.map((e) => [e.ticker, e])));

async function openClocked(page: Page, tickers: string[] = TEN): Promise<FakeServer> {
  await page.clock.install({ time: new Date(T0) });
  const server = await installFakeServer(page, tickers);
  await page.goto("/");
  if (tickers.length > 0) await expect(id(page, `watchlist-row-${tickers[0]}`)).toBeVisible();
  await page.clock.pauseAt(new Date(NOW));
  return server;
}

async function connect(page: Page, session = OLD) {
  await emit(page, "open");
  await emit(page, "feed_status", feedEvent(session));
}

/** Two prices a second apart, so every row of the first three has a drawn line and a count of 2. */
async function fill(page: Page, session = OLD) {
  for (const seconds of [0, 1]) {
    await send(page, ...["AAPL", "GOOGL", "MSFT"].map((t) => entry(t, 100 + seconds, session, seconds)));
  }
}

function restartList(session: string, version = 1) {
  return {
    state_version: version,
    feed_status: "healthy",
    items: TEN.map((ticker) => quote(ticker, { session_id: session })),
  };
}

test("the first feed_status after load is not a restart", async ({ page }) => {
  await openClocked(page);
  await connect(page);
  await expect(id(page, "feed-status")).toHaveAttribute("data-session-id", OLD);
  await expect(notice(page)).toHaveCount(0);
  await expect(id(page, "restart-region")).toHaveAttribute("role", "status");
});

test("a reconnect with the same session shows no strip and keeps the charts", async ({ page }) => {
  await openClocked(page);
  await connect(page);
  await fill(page);
  await expect(count0(page, "AAPL")).toHaveAttribute("data-point-count", "2");

  await emit(page, "error");
  await emit(page, "open");
  await emit(page, "feed_status", feedEvent(OLD, { state_version: 1 }));

  await expect(notice(page)).toHaveCount(0);
  await expect(count0(page, "AAPL")).toHaveAttribute("data-point-count", "2");
  await expect(id(page, "price-AAPL")).toHaveText("101.00");
});

test.describe("a different session", () => {
  test("shows the strip at once, clears what is no longer true and keeps what the user was doing", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 560 });
    const server = await openClocked(page);
    await connect(page);
    await fill(page);
    await page.clock.runFor(1000);
    await expect(id(page, "price-AAPL")).not.toHaveAttribute("data-flash");
    await id(page, "row-select-MSFT").click();
    await id(page, "watchlist-add-input").fill("zz");
    const list = id(page, "watchlist-list");
    await list.evaluate((el) => (el.scrollTop = 96));
    await expect(id(page, "chart-canvas")).toHaveAttribute("data-point-count", "2");
    await expect(id(page, "price-AAPL")).toHaveText("101.00");

    const held = gate();
    server.script.GET.push({ hold: held.promise, json: restartList(NEW) });
    const gets = count(server, "GET");
    await emit(page, "feed_status", feedEvent(NEW, { state_version: 1 }));

    await expect(notice(page)).toHaveText(new RegExp(`^${SIMULATOR}\\s*Dismiss$`));
    expect(count(server, "GET")).toBe(gets + 1);
    await expect(id(page, "feed-status")).toHaveAttribute("data-session-id", NEW);
    for (const ticker of ["AAPL", "GOOGL", "MSFT", "TSLA"]) {
      await expect(id(page, `price-${ticker}`)).toHaveText("Waiting");
      await expect(id(page, `row-status-${ticker}`)).toHaveText("Unavailable");
      await expect(id(page, `row-change-${ticker}`)).toHaveText("--");
      await expect(count0(page, ticker)).toHaveAttribute("data-point-count", "0");
    }
    await expect(id(page, "source-age")).toHaveText("--");
    await expect(id(page, "chart-canvas")).toHaveAttribute("data-point-count", "0");
    await expect(id(page, "chart-state")).toHaveAttribute("data-state", "waiting");

    await expect(id(page, "watchlist-row-MSFT")).toHaveAttribute("data-selected", "true");
    await expect(id(page, "watchlist-add-input")).toHaveValue("ZZ");
    await expect(id(page, "watchlist-row-AAPL")).toBeVisible();
    expect(await list.evaluate((el) => el.scrollTop)).toBe(96);
    await expect(list.locator("li")).toHaveCount(10);

    await send(page, entry("AAPL", 55, OLD, 2));
    await expect(id(page, "price-AAPL")).toHaveText("Waiting");
    await expect(count0(page, "AAPL")).toHaveAttribute("data-point-count", "0");

    held.open();
    await expect(id(page, "watchlist-list")).toHaveAttribute("data-state-version", "1");
    await expect(notice(page)).toHaveCount(1);

    await send(page, entry("AAPL", 190.5, NEW, 3));
    await expect(id(page, "price-AAPL")).toHaveText("190.50");
    await expect(id(page, "price-AAPL")).not.toHaveAttribute("data-flash");
    await send(page, entry("AAPL", 191, NEW, 4));
    await expect(id(page, "price-AAPL")).toHaveAttribute("data-flash", "up");
    await expect(count0(page, "AAPL")).toHaveAttribute("data-point-count", "2");
  });

  test("the strip uses the Massive wording for a Massive session", async ({ page }) => {
    await openClocked(page);
    await connect(page);
    await emit(page, "feed_status", feedEvent(NEW, { market_mode: "massive" }));
    await expect(notice(page)).toContainText(MASSIVE);
    await expect(notice(page)).not.toContainText("Simulator");
  });

  test("a failed refetch keeps the strip and the rows and shows the stale warning until a list is applied", async ({
    page,
  }) => {
    const server = await openClocked(page);
    await connect(page);
    server.script.GET.push({ status: 500, json: {} });
    await emit(page, "feed_status", feedEvent(NEW));

    await expect(notice(page)).toBeVisible();
    await expect(id(page, "watchlist-message")).toHaveText("Watchlist not refreshed. Retrying.");
    await expect(id(page, "watchlist-list")).toHaveAttribute("data-stale", "true");
    await expect(id(page, "watchlist-list").locator("li")).toHaveCount(10);

    await page.clock.runFor(3000);
    await expect(id(page, "watchlist-list")).toHaveAttribute("data-stale", "false");
    await expect(id(page, "watchlist-message")).toHaveText("");
    await expect(notice(page)).toBeVisible();
  });

  test("a lower state_version in the new session is applied once and does not loop", async ({ page }) => {
    const server = await openClocked(page);
    await connect(page);
    await id(page, "watchlist-add-input").fill("nvo");
    await id(page, "watchlist-add-button").click();
    await expect(id(page, "watchlist-list")).toHaveAttribute("data-state-version", "2");

    server.version = 1;
    server.tickers = [...TEN];
    const gets = count(server, "GET");
    await emit(page, "feed_status", feedEvent(NEW, { state_version: 1 }));
    await expect(id(page, "watchlist-list")).toHaveAttribute("data-state-version", "1");
    await page.clock.runFor(2000);
    expect(count(server, "GET")).toBe(gets + 1);
    await expect(id(page, "watchlist-list").locator("li")).toHaveCount(10);
  });
});

test.describe("the strip", () => {
  test("stays until dismissed, never stacks, comes back on the next restart and not on a reload", async ({ page }) => {
    await openClocked(page);
    await connect(page);
    await emit(page, "feed_status", feedEvent(NEW));
    await expect(notice(page)).toHaveText(new RegExp(`^${SIMULATOR}`));

    await page.clock.runFor(60_000);
    await expect(notice(page)).toBeVisible();

    await emit(page, "feed_status", feedEvent(THIRD, { market_mode: "massive" }));
    await expect(notice(page)).toHaveCount(1);
    await expect(notice(page)).toContainText(MASSIVE);

    await id(page, "restart-dismiss").click();
    await expect(notice(page)).toHaveCount(0);
    await expect(id(page, "row-select-AAPL")).toBeFocused();

    await emit(page, "feed_status", feedEvent(OLD));
    await expect(notice(page)).toHaveCount(1);
    await expect(notice(page)).toContainText(SIMULATOR);

    await page.reload();
    await expect(id(page, "watchlist-row-AAPL")).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
  });

  test("Dismiss moves focus to the Add input when nothing is selected", async ({ page }) => {
    await openClocked(page, []);
    await connect(page);
    await emit(page, "feed_status", feedEvent(NEW));
    await expect(notice(page)).toBeVisible();
    await id(page, "restart-dismiss").click();
    await expect(notice(page)).toHaveCount(0);
    await expect(id(page, "watchlist-add-input")).toBeFocused();
  });
});

test("1024 x 768: both texts fit two lines of the 48px strip beside Dismiss and no row moves", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openClocked(page);
  await connect(page);
  const rows = page.locator('[data-testid^="watchlist-row-"]');
  const boxes = () =>
    rows.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height];
      }),
    );
  const before = await boxes();

  for (const [session, mode] of [
    [NEW, "simulator"],
    [THIRD, "massive"],
  ] as const) {
    await emit(page, "feed_status", feedEvent(session, { market_mode: mode }));
    await expect(notice(page)).toBeVisible();
    const box = (await notice(page).boundingBox())!;
    expect(box.height).toBe(48);
    const dismiss = (await id(page, "restart-dismiss").boundingBox())!;
    expect([dismiss.width, dismiss.height]).toEqual([72, 24]);

    const layout = await notice(page).evaluate((el) => {
      const text = el.querySelector("span")!;
      const range = document.createRange();
      range.selectNodeContents(text);
      const rect = range.getBoundingClientRect();
      const button = el.querySelector("button")!.getBoundingClientRect();
      const frame = el.getBoundingClientRect();
      return {
        lines: Math.round(rect.height / 20),
        clipped: el.scrollHeight > el.clientHeight || text.scrollHeight > text.clientHeight,
        overlap: rect.right > button.left,
        outside: rect.top < frame.top || rect.bottom > frame.bottom,
      };
    });
    expect(layout.lines).toBeLessThanOrEqual(2);
    expect(layout).toMatchObject({ clipped: false, overlap: false, outside: false });

    expect(await boxes()).toEqual(before);
    expect((await id(page, "chart-canvas").boundingBox())!.height).toBeGreaterThanOrEqual(210);
  }
});

test("a restart emitted before any tracked state does not throw on an empty watchlist", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openClocked(page, []);
  await connect(page);
  await emit(page, "feed_status", feedEvent(NEW));
  await expect(notice(page)).toBeVisible();
  expect(errors).toEqual([]);
});
