import { expect, test, type Page, type Route } from "@playwright/test";
import type { FeedEvent, PortfolioPosition, WatchlistItem } from "../../frontend/lib/types";
import { emit, installFakeStream, quote } from "./fake-stream";

const T0 = "2026-11-16T15:00:00.000Z";
const LONG = "ABCDEFGHIJ";
const SESSION = "00000000-0000-4000-8000-000000000000";

const message = (page: Page) => page.getByTestId("trade-message");
const buy = (page: Page) => page.getByTestId("trade-buy");

function fresh(ticker: string, price: number) {
  return quote(ticker, { price, quoted_at: T0, fetched_at: T0, status: "fresh" });
}

function feedEvent(overrides: Partial<FeedEvent> = {}): FeedEvent {
  return {
    feed_status: "healthy",
    market_mode: "simulator",
    session_id: SESSION,
    state_version: 1,
    chat_revision: 0,
    ...overrides,
  };
}

function holding(item: WatchlistItem, quantity: number, avgCost: number): PortfolioPosition {
  const { ticker, added_at: _added, ...q } = item;
  return {
    ticker,
    quantity,
    avg_cost: avgCost,
    current_price: item.price,
    market_value: null,
    unrealized_pnl: null,
    pnl_percent: null,
    quote: q,
  };
}

/** Open on a fake clock paused one second after T0 with the given watchlist and `/api/portfolio` answer. */
async function open(page: Page, items: WatchlistItem[], cash: number, positions: PortfolioPosition[] = []) {
  await page.clock.install({ time: new Date(Date.parse(T0) - 9000) });
  await installFakeStream(page, items);
  await page.route("**/api/portfolio", (route) =>
    route.fulfill({
      json: {
        state_version: 1,
        as_of: T0,
        cash_balance: cash,
        total_value: positions.length ? null : cash,
        profit: positions.length ? null : cash - 10000,
        valuation_status: "fresh",
        positions,
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByTestId("header-cash")).toContainText("$");
  await page.clock.pauseAt(new Date(Date.parse(T0) + 1000));
}

/** Region height and clipping for the current text: the region and its clamped text both fit. */
async function regionFit(page: Page) {
  return message(page).evaluate((region) => {
    const text = region.querySelector("span[title]")!;
    const range = document.createRange();
    range.selectNodeContents(text);
    return {
      height: region.getBoundingClientRect().height,
      regionClipped: region.scrollHeight > region.clientHeight,
      textClipped: text.scrollHeight > text.clientHeight || text.scrollWidth > text.clientWidth,
      lines: Math.round(range.getBoundingClientRect().height / 20),
    };
  });
}

test("1024 x 768 the longest rejection and success texts fit two lines and the control row does not move", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  let reply: (route: Route) => Promise<void>;
  reply = (route) =>
    route.fulfill({
      status: 400,
      json: { detail: `The ${LONG} quote is stale. Wait for a fresh price, then retry.` },
    });
  await open(page, [fresh(LONG, 10000)], 999999.99);
  await page.route("**/api/portfolio/trade", (route) => reply(route));

  await page.getByTestId("trade-ticker").fill(LONG);
  await page.getByTestId("trade-quantity").fill("12.12345678");
  const before = (await buy(page).boundingBox())!;

  await buy(page).click();
  await expect(message(page)).toHaveText(`The ${LONG} quote is stale. Wait for a fresh price, then retry.`);
  await expect(message(page)).toHaveAttribute("data-tone", "error");
  const rejected = await regionFit(page);
  expect(rejected).toMatchObject({ height: 40, regionClipped: false, textClipped: false });
  expect(rejected.lines).toBeLessThanOrEqual(2);
  expect(await buy(page).boundingBox()).toEqual(before);

  reply = (route) =>
    route.fulfill({
      json: {
        request_id: "00000000-0000-4000-8000-0000000000aa",
        status: "executed",
        state_version: 2,
        trade: {
          id: "00000000-0000-4000-8000-0000000000bb",
          ticker: LONG,
          side: "buy",
          quantity: 12.12345678,
          price: 10000,
          total: 121234.5678,
          executed_at: T0,
          quoted_at: T0,
          fetched_at: T0,
        },
        cash_balance: 878765.4222,
        position: { ticker: LONG, quantity: 12.12345678, avg_cost: 10000 },
        watchlist_added: true,
      },
    });
  await buy(page).click();
  await expect(message(page)).toHaveText(`Bought 12.12345678 ${LONG} at 10,000.00. Added to watchlist.`);
  await expect(message(page)).toHaveAttribute("data-tone", "success");
  const filled = await regionFit(page);
  expect(filled).toMatchObject({ height: 40, regionClipped: false, textClipped: false });
  expect(filled.lines).toBeLessThanOrEqual(2);
  expect(await buy(page).boundingBox()).toEqual(before);
});

test("1440 x 900 five Positions columns fit with a 10-character ticker, an 11-character quantity and a 9-character price", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const item = fresh(LONG, 10000);
  await open(page, [item], 878765.42, [holding(item, 12.12345678, 9000)]);
  await expect(page.getByTestId(`position-row-${LONG}`)).toBeVisible();

  const body = page.getByTestId("positions-table").locator("xpath=..");
  const fit = await body.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
  expect(fit.scrollWidth).toBeLessThanOrEqual(fit.clientWidth);

  const cells = await page.getByTestId(`position-row-${LONG}`).evaluate((row) => {
    const heights = [...row.querySelectorAll("td > div")].map((line) => line.getBoundingClientRect().height);
    const truncated = [...row.querySelectorAll("td *")]
      .filter(
        (node) =>
          node instanceof HTMLElement &&
          !node.matches(".sr-only, .row-select") && // the ticker may ellipsise by design and carries a title
          node.scrollWidth > node.clientWidth,
      )
      .map((node) => `${node.tagName} "${node.textContent}" ${node.scrollWidth}>${node.clientWidth}`);
    return { columns: row.querySelectorAll("td").length, rowHeight: row.getBoundingClientRect().height, heights, truncated };
  });
  expect(cells.columns).toBe(5);
  expect(cells.rowHeight).toBe(40);
  expect(cells.heights.length).toBeGreaterThan(0);
  expect(cells.heights.every((height) => height === 20)).toBe(true);
  expect(cells.truncated).toEqual([]);

  await expect(page.getByTestId(`position-select-${LONG}`)).toHaveAttribute("title", LONG);
  await expect(page.getByTestId(`position-qty-${LONG}`)).toHaveText("12.12345678");
  await expect(page.getByTestId(`position-price-${LONG}`)).toHaveText("10,000.00");
  for (const column of ["Ticker", "Qty / Avg", "Price", "P&L"]) {
    await expect(page.getByTestId("positions-table").getByRole("columnheader", { name: column, exact: true })).toBeVisible();
  }
  await expect(page.getByTestId(`position-sell-all-${LONG}`)).toBeVisible();
});

test("1024 x 768 with Total and Cash at 11 characters the 40px header stays on one line while Degraded and while Reconnecting", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, [fresh("AAPL", 100)], 999999.99);
  await expect(page.getByTestId("header-total")).toHaveText("$999,999.99");
  await expect(page.getByTestId("header-cash")).toHaveText("$999,999.99");

  await emit(page, "open");
  await emit(page, "feed_status", feedEvent({ feed_status: "degraded" }));
  await expect(page.getByTestId("connection-status")).toHaveText("Connected");
  await expect(page.getByTestId("feed-status")).toHaveText("Degraded Simulator");
  await expectHeaderOneLine(page);

  await emit(page, "error");
  await expect(page.getByTestId("connection-status")).toHaveText("Reconnecting");
  await expectHeaderOneLine(page);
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
