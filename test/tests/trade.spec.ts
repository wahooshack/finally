import { expect, test, type Page } from "@playwright/test";
import { closeStream, installFakeStream, quote } from "./fake-stream";

const T0 = "2026-11-16T15:00:00.000Z";

const message = (page: Page) => page.getByTestId("trade-message");
const buy = (page: Page) => page.getByTestId("trade-buy");

const AAPL = quote("AAPL", { price: 190.5, quoted_at: T0, fetched_at: T0, status: "fresh" });

function cashOnly() {
  return {
    state_version: 1,
    as_of: T0,
    cash_balance: 10000,
    total_value: 10000,
    profit: 0,
    valuation_status: "fresh",
    positions: [],
  };
}

interface Opened {
  /** Every request_id the browser sent to the trade route, in order */
  trades: string[];
  portfolioGets: () => number;
  /** From now on `/api/portfolio` answers 500 */
  failPortfolio: () => void;
}

/** Open the page on a fake clock paused one second after T0, with a cash-only portfolio and a fresh AAPL. */
async function open(page: Page, trade: Parameters<Page["route"]>[1], extra = [quote("MSFT")]): Promise<Opened> {
  let gets = 0;
  let failing = false;
  const trades: string[] = [];
  await page.clock.install({ time: new Date(Date.parse(T0) - 9000) });
  await installFakeStream(page, [AAPL, ...extra]);
  await page.route("**/api/portfolio", (route) => {
    gets += 1;
    return failing ? route.fulfill({ status: 500, json: { detail: "no" } }) : route.fulfill({ json: cashOnly() });
  });
  await page.route("**/api/portfolio/trade", (route) => {
    trades.push(route.request().postDataJSON().request_id);
    return trade(route, route.request());
  });
  await page.goto("/");
  await expect(page.getByTestId("header-cash")).toHaveText("$10,000.00");
  await page.clock.pauseAt(new Date(Date.parse(T0) + 1000));
  return { trades, portfolioGets: () => gets, failPortfolio: () => (failing = true) };
}

async function place(page: Page, side: "buy" | "sell", ticker = "AAPL", quantity = "1") {
  await page.getByTestId("trade-ticker").fill(ticker);
  await page.getByTestId("trade-quantity").fill(quantity);
  await page.getByTestId(`trade-${side}`).click();
}

const answer = (status: number) => (route: Parameters<Parameters<Page["route"]>[1]>[0]) =>
  route.fulfill({ status, json: { detail: "scripted" } });

const outcomes = [
  { status: 409, text: "Trade not placed. Reload the page.", refetches: 0 },
  { status: 503, text: "Trade not placed: busy. Try again.", refetches: 0 },
  { status: 422, text: "Trade not sent. Check the ticker and quantity.", refetches: 0 },
  { status: 500, text: "Trade failed (500). Try again.", refetches: 1 },
];

for (const { status, text, refetches } of outcomes) {
  test(`a ${status} answer shows its message, keeps the input and ${refetches ? "refetches once" : "does not refetch"}`, async ({
    page,
  }) => {
    const opened = await open(page, answer(status));
    const before = opened.portfolioGets();
    await place(page, "buy", "AAPL", "2");

    await expect(message(page)).toHaveText(text);
    await expect(message(page)).toHaveAttribute("data-tone", "error");
    await expect(page.getByTestId("trade-ticker")).toHaveValue("AAPL");
    await expect(page.getByTestId("trade-quantity")).toHaveValue("2");
    await page.waitForTimeout(400);
    expect(opened.portfolioGets() - before).toBe(refetches);
  });
}

test("two lost requests carry one ID, read as an unknown status and refetch once", async ({ page }) => {
  const opened = await open(page, (route) => route.abort());
  const before = opened.portfolioGets();
  await place(page, "buy");

  await expect(message(page)).toHaveText("Trade status unknown. Check Positions before retrying.");
  await expect(message(page)).toHaveAttribute("data-tone", "error");
  expect(opened.trades).toHaveLength(2);
  expect(opened.trades[1]).toBe(opened.trades[0]);
  await expect.poll(() => opened.portfolioGets() - before).toBe(1);
  await page.waitForTimeout(300);
  expect(opened.portfolioGets() - before).toBe(1);
});

test("a quote that ages past 60 s pauses trading while the stream is down, a fresh one does not", async ({ page }) => {
  await open(page, answer(500));
  await page.getByTestId("trade-ticker").fill("AAPL");
  await closeStream(page);
  await expect(buy(page)).toHaveAttribute("aria-disabled", "false");
  await expect(message(page)).toHaveText("");

  await page.clock.runFor(61_000);
  await expect(buy(page)).toHaveAttribute("aria-disabled", "true");
  await expect(message(page)).toHaveText("AAPL quote is stale. Trading paused. Quote age 1m.");
  await expect(message(page)).toHaveAttribute("data-tone", "info");
  await expect(message(page).locator('[role="status"]')).toHaveText("AAPL quote is stale. Trading paused.");
  await expect(message(page).locator('[role="alert"]')).toHaveText("");
  await expect(buy(page)).toHaveAccessibleDescription("AAPL quote is stale. Trading paused. Quote age 1m.");

  await page.clock.runFor(60_000);
  await expect(message(page)).toHaveText("AAPL quote is stale. Trading paused. Quote age 2m.");
  await expect(message(page).locator('[role="status"]')).toHaveText("AAPL quote is stale. Trading paused.");
});

test("the region shows a message first, then the not-refreshed warning, then the paused reason", async ({ page }) => {
  const opened = await open(page, answer(500));
  opened.failPortfolio();
  await place(page, "buy");
  await expect(message(page)).toHaveText("Trade failed (500). Try again.");
  await expect(message(page).locator('[role="alert"]')).toHaveText("Trade failed (500). Try again.");
  await expect(message(page).locator('[role="status"]')).toHaveText("");

  await page.getByTestId("trade-ticker").fill("MSFT");
  await expect(message(page)).toHaveText("Positions not refreshed. Retrying.");
  await expect(message(page).locator('[role="alert"]')).toHaveText("Positions not refreshed. Retrying.");
  await expect(message(page)).toHaveAttribute("data-tone", "error");
});

test("a keystroke clears a message and the paused reason or nothing shows again", async ({ page }) => {
  await open(page, answer(409));
  await place(page, "buy");
  await expect(message(page)).toHaveText("Trade not placed. Reload the page.");

  await page.getByTestId("trade-ticker").fill("MSFT");
  await expect(message(page)).toHaveText("No MSFT quote yet. Trading paused.");
  await expect(message(page).locator('[role="status"]')).toHaveText("No MSFT quote yet. Trading paused.");
  await expect(message(page).locator('[role="alert"]')).toHaveText("");
  await page.getByTestId("trade-ticker").fill("AAPL");
  await expect(message(page)).toHaveText("");
});

test("a pasted 30-character ticker stays whole and the message carries a full-text title", async ({ page }) => {
  await open(page, answer(500));
  const pasted = "ABCDEFGHIJKLMNOPQRSTUVWXYZABCD";
  await place(page, "buy", pasted);

  await expect(page.getByTestId("trade-ticker")).toHaveValue(pasted);
  await expect(message(page)).toHaveText("Tickers are 1 to 10 letters or dots.");
  await expect(message(page).locator("span[title]")).toHaveAttribute("title", "Tickers are 1 to 10 letters or dots.");
  await expect(page.getByTestId("trade-ticker")).toHaveAttribute("aria-invalid", "true");
});

test("Enter in either input sends no trade", async ({ page }) => {
  const opened = await open(page, answer(500));
  await page.getByTestId("trade-ticker").fill("AAPL");
  await page.getByTestId("trade-quantity").fill("1");
  await page.getByTestId("trade-ticker").press("Enter");
  await page.getByTestId("trade-quantity").press("Enter");
  await page.waitForTimeout(400);
  expect(opened.trades).toEqual([]);
});
