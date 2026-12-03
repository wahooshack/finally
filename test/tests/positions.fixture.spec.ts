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
