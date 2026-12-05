import { expect, test, type Page } from "@playwright/test";
import type { FeedEvent, PortfolioPosition, QuoteFrame, WatchlistItem } from "../../frontend/lib/types";
import { gate, type Reply } from "./fake-server";
import { closeStream, emit, installFakeStream, quote } from "./fake-stream";

const OLD = "00000000-0000-4000-8000-000000000001";
const NEW = "00000000-0000-4000-8000-000000000002";
const T0 = "2026-11-16T15:00:00.000Z";
const CASH = 9800;

const id = (page: Page, testId: string) => page.getByTestId(testId);

/** A mutable `/api/portfolio` behind the page: the applied version, the holdings and one-shot scripted answers. */
interface Portfolio {
  calls: number;
  version: number;
  positions: PortfolioPosition[];
  script: Reply[];
}

function fresh(ticker: string, price: number, overrides: Partial<WatchlistItem> = {}) {
  return quote(ticker, { price, quoted_at: T0, fetched_at: T0, status: "fresh", ...overrides });
}

/** A holding whose `quote` is the given watchlist-shaped quote (default: no quote yet). */
function position(ticker: string, quantity: number, avgCost: number, item: WatchlistItem = quote(ticker)) {
  const { ticker: _ticker, added_at: _added, ...q } = item;
  return {
    ticker,
    quantity,
    avg_cost: avgCost,
    current_price: item.price,
    market_value: null,
    unrealized_pnl: null,
    pnl_percent: null,
    quote: q,
  } satisfies PortfolioPosition;
}

function feedEvent(session: string, version: number): FeedEvent {
  return { feed_status: "healthy", market_mode: "simulator", session_id: session, state_version: version, chat_revision: 0 };
}

function frame(...items: WatchlistItem[]): QuoteFrame {
  return Object.fromEntries(items.map((item) => [item.ticker, { ...item, timestamp: 1 }]));
}

/** Install the fake stream with an empty watchlist, so holdings are the only source of their quotes. */
async function install(page: Page, positions: PortfolioPosition[]): Promise<Portfolio> {
  const server: Portfolio = { calls: 0, version: 1, positions, script: [] };
  await installFakeStream(page, []);
  await page.route("**/api/portfolio", async (route) => {
    server.calls += 1;
    const scripted = server.script.shift();
    if (scripted?.hold) await scripted.hold;
    if (scripted?.status !== undefined) return route.fulfill({ status: scripted.status, json: scripted.json ?? {} });
    return route.fulfill({
      json: {
        state_version: server.version,
        as_of: T0,
        cash_balance: CASH,
        total_value: null,
        profit: null,
        valuation_status: "fresh",
        positions: server.positions,
      },
    });
  });
  return server;
}

/** Open on a fake clock paused one second after T0, so quote ages are exact. */
async function open(page: Page, positions: PortfolioPosition[]): Promise<Portfolio> {
  await page.clock.install({ time: new Date(Date.parse(T0) - 9000) });
  const server = await install(page, positions);
  await page.goto("/");
  await expect(id(page, "positions-table")).toBeVisible();
  await page.clock.pauseAt(new Date(Date.parse(T0) + 1000));
  return server;
}

async function connect(page: Page, version = 1) {
  await emit(page, "open");
  await emit(page, "feed_status", feedEvent(OLD, version));
}

const totalBlank = (page: Page) => id(page, "header-total").locator('[aria-hidden="true"]');

test("an unavailable holding stays listed with dashes, a sub-row and a blank total", async ({ page }) => {
  await open(page, [position("AAPL", 2, 100)]);

  await expect(id(page, "position-row-AAPL")).toHaveAttribute("data-status", "unavailable");
  await expect(id(page, "position-price-AAPL")).toHaveText("--");
  await expect(id(page, "position-pnl-AAPL")).toHaveText("--");
  await expect(id(page, "position-pnl-pct-AAPL")).toHaveText("--");
  await expect(id(page, "position-qty-AAPL")).toHaveText("2");
  await expect(id(page, "position-status-AAPL")).toHaveText("Unavailable. No quote yet. Trading paused.");
  await expect(id(page, "position-sell-all-AAPL")).toHaveAttribute("aria-describedby", "position-status-text-AAPL");
  await expect(id(page, "position-sell-all-AAPL")).toHaveAccessibleDescription(
    "Unavailable. No quote yet. Trading paused.",
  );
  await expect(id(page, "positions-profit")).toHaveText("--");
  await expect(id(page, "positions-valuation")).toHaveText("Unavailable");
  await expect(totalBlank(page)).toHaveText("--");
});

test("a holding ages into Stale on the local clock while the stream is closed", async ({ page }) => {
  await open(page, [position("AAPL", 2, 100, fresh("AAPL", 110))]);
  await expect(id(page, "position-row-AAPL")).toHaveAttribute("data-status", "fresh");
  await expect(id(page, "positions-profit")).toHaveText("+$20.00");
  await expect(id(page, "header-total")).toHaveText("$10,020.00");
  await expect(id(page, "position-sell-all-AAPL")).not.toHaveAttribute("aria-describedby");
  await emit(page, "open");
  await closeStream(page);

  await page.clock.runFor(61_000);
  await expect(id(page, "position-row-AAPL")).toHaveAttribute("data-status", "stale");
  await expect(id(page, "position-status-AAPL")).toHaveText(/^Stale, \d+[smhd] old\. Indicative\. Trading paused\.$/);
  await expect(id(page, "position-price-AAPL")).toHaveText("110.00");
  await expect(id(page, "position-pnl-AAPL")).toHaveText("+20.00");
  await expect(id(page, "positions-profit")).toHaveText("--");
  await expect(id(page, "positions-valuation")).toHaveText("Stale");
  await expect(totalBlank(page)).toHaveText("--");
  await expect(id(page, "position-sell-all-AAPL")).toHaveAccessibleDescription(
    /^Stale, \d+[smhd] old\. Indicative\. Trading paused\.$/,
  );
});

test("loading shows while the first answer is held, a failed first load retries every 3 s", async ({ page }) => {
  await page.clock.install({ time: new Date(T0) });
  const held = gate();
  const server = await install(page, [position("AAPL", 1, 100, fresh("AAPL", 100))]);
  server.script.push({ hold: held.promise, status: 500, json: { detail: "down" } });
  await page.goto("/");
  await expect(page.getByText("Loading positions", { exact: true })).toBeVisible();
  await expect(id(page, "positions-valuation")).toHaveCount(0);

  held.open();
  await expect(page.getByText("Could not load positions. Retrying.", { exact: true })).toBeVisible();
  await expect(id(page, "positions-table")).toHaveCount(0);
  expect(server.calls).toBe(1);

  await page.clock.runFor(3000);
  await expect(id(page, "positions-table")).toBeVisible();
  expect(server.calls).toBe(2);
});

test("a failed refetch keeps the rows and marks the table stale", async ({ page }) => {
  const server = await open(page, [position("AAPL", 1, 100, fresh("AAPL", 100))]);
  await connect(page, 1);
  await expect(id(page, "positions-table")).toHaveAttribute("data-stale", "false");

  server.script.push({ status: 500, json: {} });
  await emit(page, "feed_status", feedEvent(OLD, 2));
  await expect(id(page, "positions-table")).toHaveAttribute("data-stale", "true");
  await expect(id(page, "position-row-AAPL")).toBeVisible();

  server.version = 2;
  await page.clock.runFor(3000);
  await expect(id(page, "positions-table")).toHaveAttribute("data-stale", "false");
  await expect(id(page, "positions-table")).toHaveAttribute("data-state-version", "2");
});

test("long text, tiny quantities and many rows at 1440 x 900", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const server = await open(page, [position("ABCDEFGHIJ", 1, 100, fresh("ABCDEFGHIJ", 100))]);
  await connect(page, 1);

  const ticker = id(page, "position-select-ABCDEFGHIJ");
  await expect(ticker).toHaveAttribute("title", "ABCDEFGHIJ");
  await expect(ticker).toContainText("ABCDEFGHIJ chart");
  expect(await ticker.evaluate((el) => [getComputedStyle(el).textOverflow, el.scrollWidth > el.clientWidth])).toEqual([
    "ellipsis",
    true,
  ]);
  expect((await id(page, "position-row-ABCDEFGHIJ").boundingBox())!.height).toBe(40);
  await expect(page.locator('[data-testid^="position-row-"]')).toHaveCount(1);

  const many = ["AAA", "BBB", "CCC", "DDD", "EEE", "QTY"].map((t) =>
    position(t, t === "QTY" ? 1e-9 : 1, 100, fresh(t, 100)),
  );
  server.positions = many;
  server.version = 2;
  await emit(page, "feed_status", feedEvent(OLD, 2));
  await expect(id(page, "position-row-QTY")).toBeAttached();

  await expect(id(page, "position-qty-QTY")).toHaveText("<0.00000001");
  await expect(id(page, "position-qty-QTY")).toHaveAttribute("title", "Quantity 1e-9");
  const body = id(page, "positions-table").locator("..");
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const header = (await page.getByTestId("positions-table").locator('th:has-text("Ticker")').boundingBox())!;
  const frameTop = (await body.boundingBox())!;
  expect(Math.abs(header.y - frameTop.y)).toBeLessThanOrEqual(1);
  const scrolled = await page.evaluate(() => {
    const d = document.documentElement;
    return { vertical: d.scrollHeight > innerHeight, top: d.scrollTop };
  });
  expect(scrolled).toEqual({ vertical: false, top: 0 });
  const heights = await page
    .locator('[data-testid^="position-row-"]')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(heights).toEqual(Array(6).fill(40));
});

test("a new session shows every holding as Unavailable and blanks the total, then one refetch refills", async ({
  page,
}) => {
  const server = await open(page, [position("AAPL", 2, 100, fresh("AAPL", 110))]);
  await connect(page, 1);
  await expect(id(page, "position-row-AAPL")).toHaveAttribute("data-status", "fresh");
  const before = server.calls;

  server.positions = [position("AAPL", 2, 100)];
  await emit(page, "feed_status", feedEvent(NEW, 1));

  await expect.poll(() => server.calls).toBe(before + 1);
  await expect(id(page, "position-row-AAPL")).toHaveAttribute("data-status", "unavailable");
  await expect(id(page, "position-price-AAPL")).toHaveText("--");
  await expect(id(page, "positions-profit")).toHaveText("--");
  await expect(totalBlank(page)).toHaveText("--");
  await expect(id(page, "header-cash")).toHaveText("$9,800.00");
  await expect(id(page, "position-qty-AAPL")).toHaveText("2");

  await emit(page, "message", frame(fresh("AAPL", 120, { session_id: NEW })));
  await expect(id(page, "position-price-AAPL")).toHaveText("120.00");
  await expect(id(page, "position-row-AAPL")).toHaveAttribute("data-status", "fresh");
  expect(server.calls).toBe(before + 1);
});

test("a higher state_version alone refetches the portfolio once", async ({ page }) => {
  const server = await open(page, [position("AAPL", 1, 100, fresh("AAPL", 100))]);
  await connect(page, 1);
  const before = server.calls;

  server.version = 2;
  await emit(page, "feed_status", feedEvent(OLD, 2));
  await expect.poll(() => server.calls).toBe(before + 1);
  await expect(id(page, "positions-table")).toHaveAttribute("data-state-version", "2");

  await emit(page, "feed_status", feedEvent(OLD, 2));
  await page.clock.runFor(2000);
  expect(server.calls).toBe(before + 1);
});
