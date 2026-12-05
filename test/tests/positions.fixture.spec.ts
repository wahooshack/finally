import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/** Posts one fixture control; the fixture app exists only on the E2E_FIXTURE=1 server. */
async function control(request: APIRequestContext, path: string, data: object = {}) {
  const response = await request.post(`/api/__test__/${path}`, { data });
  expect(response.status()).toBe(200);
  return response.json();
}

/** Publishes a quote until the ticker is subscribed and the source accepts it. */
async function publish(request: APIRequestContext, ticker: string, price: number) {
  await expect
    .poll(async () => (await control(request, "quote", { ticker, price })).accepted as boolean, { timeout: 15000 })
    .toBe(true);
}

/** Types the ticker and quantity into the trade bar and presses one side. */
async function trade(page: Page, ticker: string, quantity: string, side: "buy" | "sell") {
  await page.getByTestId("trade-ticker").fill(ticker);
  await page.getByTestId("trade-quantity").fill(quantity);
  await page.getByTestId(`trade-${side}`).click();
}

const id = (page: Page, testId: string) => page.getByTestId(testId);

test.beforeEach(async ({ request }) => {
  await control(request, "reset");
});

test("a fresh start shows the empty line, zero profit and a fresh valuation", async ({ page }) => {
  await page.goto("/");
  await expect(id(page, "positions-empty")).toHaveText("No open positions. Use the Trade panel to buy.");
  await expect(id(page, "positions-profit")).toHaveText("$0.00");
  await expect(id(page, "positions-valuation")).toHaveText("Fresh");
  await expect(id(page, "positions-table")).toHaveCount(0);
});

test("holdings show live values, profit, and select the chart ticker", async ({ page, request }) => {
  await page.goto("/");
  await expect(id(page, "connection-status")).toHaveText("Connected", { timeout: 15000 });
  await publish(request, "AAPL", 190.5);
  await publish(request, "MSFT", 400);
  await expect(id(page, "price-AAPL")).toHaveText("190.50");
  await expect(id(page, "price-MSFT")).toHaveText("400.00");

  await trade(page, "MSFT", "1", "buy");
  await expect(id(page, "position-row-MSFT")).toBeVisible();
  await trade(page, "AAPL", "1", "buy");
  await expect(id(page, "position-row-AAPL")).toBeVisible();

  const order = await page
    .locator('[data-testid^="position-row-"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
  expect(order).toEqual(["position-row-AAPL", "position-row-MSFT"]);
  await expect(id(page, "position-qty-AAPL")).toHaveText("1");
  await expect(id(page, "position-avg-AAPL")).toHaveText("190.50");
  await expect(id(page, "position-price-AAPL")).toHaveText("190.50");
  await expect(id(page, "position-pnl-AAPL")).toHaveText("0.00");
  await expect(id(page, "position-pnl-pct-AAPL")).toHaveText("0.00%");

  await publish(request, "AAPL", 200);
  await expect(id(page, "position-price-AAPL")).toHaveText("200.00");
  await expect(id(page, "position-pnl-AAPL")).toHaveText("+9.50");
  await expect(id(page, "position-pnl-pct-AAPL")).toHaveText("+4.99%");
  await expect(id(page, "positions-profit")).toHaveText("+$9.50");
  await expect(id(page, "positions-valuation")).toHaveText("Fresh");

  await id(page, "position-select-MSFT").click();
  await expect(id(page, "position-row-MSFT")).toHaveAttribute("data-selected", "true");
  await expect(id(page, "chart-ticker")).toHaveText("MSFT");
});

test("aged quotes turn stale with a sub-row, indicative values and a blank profit", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(id(page, "connection-status")).toHaveText("Connected", { timeout: 15000 });
  await publish(request, "AAPL", 190.5);
  await expect(id(page, "price-AAPL")).toHaveText("190.50");
  await trade(page, "AAPL", "1", "buy");
  await expect(id(page, "position-row-AAPL")).toBeVisible();
  await publish(request, "AAPL", 200);
  await expect(id(page, "position-pnl-AAPL")).toHaveText("+9.50");

  await control(request, "clock", { advance: 61 });
  await expect(id(page, "position-row-AAPL")).toHaveAttribute("data-status", "stale", { timeout: 5000 });
  await expect(id(page, "position-status-AAPL")).toHaveText(
    /^Stale, \d+[smhd] old\. Indicative\. Trading paused\.$/,
  );
  await expect(id(page, "position-pnl-AAPL")).toHaveText("+9.50");
  await expect(id(page, "positions-profit")).toHaveText("--");
  await expect(id(page, "positions-valuation")).toHaveText("Stale");
});

test("a partial sell keeps the row in place with the smaller quantity", async ({ page, request }) => {
  await page.goto("/");
  await expect(id(page, "connection-status")).toHaveText("Connected", { timeout: 15000 });
  await publish(request, "MSFT", 400);
  await publish(request, "AAPL", 190.5);
  await expect(id(page, "price-AAPL")).toHaveText("190.50");
  await trade(page, "MSFT", "1", "buy");
  await expect(id(page, "position-row-MSFT")).toBeVisible();
  await trade(page, "AAPL", "1", "buy");
  await expect(id(page, "position-row-AAPL")).toBeVisible();

  await control(request, "clock", { advance: 61 });
  await expect(id(page, "position-row-AAPL")).toHaveAttribute("data-status", "stale", { timeout: 5000 });
  await publish(request, "AAPL", 200);
  await expect(id(page, "position-row-AAPL")).toHaveAttribute("data-status", "fresh", { timeout: 5000 });
  await trade(page, "AAPL", "0.5", "sell");

  await expect(id(page, "position-qty-AAPL")).toHaveText("0.5");
  await expect(page.locator('[data-testid^="position-row-"]').first()).toHaveAttribute(
    "data-testid",
    "position-row-AAPL",
  );
});

/** Buys each quantity of each ticker through the API so the page starts with holdings. */
async function hold(request: APIRequestContext, tickers: Record<string, number[]>) {
  for (const [ticker, quantities] of Object.entries(tickers)) {
    for (const quantity of quantities) {
      const response = await request.post("/api/portfolio/trade", {
        data: { request_id: crypto.randomUUID(), ticker, side: "buy", quantity },
      });
      expect(response.status()).toBe(200);
    }
  }
}

/** Loads the page, publishes fresh quotes, buys, reloads and publishes again so the rows are fresh. */
async function openHolding(
  page: Page,
  request: APIRequestContext,
  prices: Record<string, number>,
  quantities: Record<string, number[]>,
) {
  await page.goto("/");
  await expect(id(page, "connection-status")).toHaveText("Connected", { timeout: 15000 });
  for (const [ticker, price] of Object.entries(prices)) await publish(request, ticker, price);
  await hold(request, quantities);
  await page.reload();
  await expect(id(page, "connection-status")).toHaveText("Connected", { timeout: 15000 });
  for (const [ticker, price] of Object.entries(prices)) await publish(request, ticker, price);
  for (const ticker of Object.keys(prices)) {
    await expect(id(page, `position-row-${ticker}`)).toHaveAttribute("data-status", "fresh", { timeout: 10000 });
  }
}

test("Sell all after buying 0.1 and 0.2 closes the position exactly", async ({ page, request }) => {
  await openHolding(page, request, { AAPL: 190.5 }, { AAPL: [0.1, 0.2] });

  const button = id(page, "position-sell-all-AAPL");
  await expect(button).toHaveText("Sell all");
  await expect(button).toHaveAccessibleName("Sell all AAPL");
  await button.click();

  await expect(id(page, "trade-message")).toHaveText("Sold 0.3 AAPL at 190.50. Position closed.");
  await expect(id(page, "positions-empty")).toBeVisible();
  const portfolio = await (await request.get("/api/portfolio")).json();
  expect(portfolio.positions).toEqual([]);
});

test("a pending Sell all reads Selling, pauses every trade control and hands focus to the next row", async ({
  page,
  request,
}) => {
  await openHolding(page, request, { AAPL: 190.5, MSFT: 400 }, { AAPL: [1], MSFT: [1] });

  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/portfolio/trade", async (route) => {
    await held;
    await route.continue();
  });

  await id(page, "position-sell-all-AAPL").focus();
  await page.keyboard.press("Enter");
  const pressed = id(page, "position-sell-all-AAPL");
  await expect(pressed).toHaveText("Selling");
  await expect(pressed).toHaveAttribute("aria-disabled", "true");
  await expect(id(page, "position-sell-all-MSFT")).toHaveAttribute("aria-disabled", "true");
  await expect(id(page, "trade-buy")).toHaveAttribute("aria-disabled", "true");
  await expect(id(page, "trade-sell")).toHaveAttribute("aria-disabled", "true");
  await expect(id(page, "trade-message")).toHaveText("Selling AAPL");
  await expect(id(page, "trade-message").locator('[role="status"]')).toHaveText("Selling AAPL");
  await expect(pressed).toHaveAttribute("aria-describedby", "trade-message");
  await expect(id(page, "position-sell-all-MSFT")).toHaveAttribute("aria-describedby", "trade-message");

  release();
  await expect(id(page, "position-row-AAPL")).toHaveCount(0);
  await expect(id(page, "position-select-MSFT")).toBeFocused();

  await id(page, "position-sell-all-MSFT").focus();
  await page.keyboard.press("Enter");
  await expect(id(page, "positions-empty")).toBeVisible();
  await expect(id(page, "trade-ticker")).toBeFocused();
});

test("Sell all is paused for a stale holding: it keeps focus and sends nothing", async ({ page, request }) => {
  await openHolding(page, request, { AAPL: 190.5 }, { AAPL: [1] });

  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/portfolio/trade") sent.push(r.url());
  });
  const button = id(page, "position-sell-all-AAPL");
  await button.focus();
  await control(request, "clock", { advance: 61 });
  await expect(id(page, "position-row-AAPL")).toHaveAttribute("data-status", "stale", { timeout: 5000 });
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await expect(id(page, "position-status-AAPL")).toBeVisible();
  await expect(button).toBeFocused();
  await button.evaluate((el) => (el as HTMLElement).click());
  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
});

test("a busy answer to Sell all shows its message, keeps the row and the focus", async ({ page, request }) => {
  await openHolding(page, request, { AAPL: 190.5 }, { AAPL: [1] });

  await page.route("**/api/portfolio/trade", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: '{"detail":"busy"}' }),
  );
  const button = id(page, "position-sell-all-AAPL");
  await button.focus();
  await page.keyboard.press("Enter");

  await expect(id(page, "trade-message")).toHaveText("Trade not placed: busy. Try again.");
  await expect(id(page, "position-row-AAPL")).toBeVisible();
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute("aria-disabled", "false");
});
