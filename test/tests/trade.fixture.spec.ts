import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/** Posts one fixture control; the fixture app exists only on the E2E_FIXTURE=1 server. */
async function control(request: APIRequestContext, path: string, data: object = {}) {
  const response = await request.post(`/api/__test__/${path}`, { data });
  expect(response.status()).toBe(200);
  return response.json();
}

/** Publishes a quote once the ticker is subscribed; returns whether the source accepted it. */
async function publish(request: APIRequestContext, ticker: string, price: number) {
  return (await control(request, "quote", { ticker, price })).accepted as boolean;
}

/** Types the ticker and quantity into the trade bar and presses one side. */
async function trade(page: Page, ticker: string, quantity: string, side: "buy" | "sell") {
  await page.getByTestId("trade-ticker").fill(ticker);
  await page.getByTestId("trade-quantity").fill(quantity);
  await page.getByTestId(`trade-${side}`).click();
}

async function openWithQuote(page: Page, request: APIRequestContext) {
  await page.goto("/");
  await expect(page.getByTestId("connection-status")).toHaveText("Connected", { timeout: 15000 });
  await expect.poll(() => publish(request, "AAPL", 190.5), { timeout: 15000 }).toBe(true);
  await expect(page.getByTestId("price-AAPL")).toHaveText("190.50");
}

test.beforeEach(async ({ request }) => {
  await control(request, "reset");
});

test("buys and sells from the trade bar and reads each outcome", async ({ page, request }) => {
  await openWithQuote(page, request);
  const message = page.getByTestId("trade-message");

  await page.getByTestId("trade-ticker").fill("aapl");
  await expect(page.getByTestId("trade-ticker")).toHaveValue("AAPL");
  await trade(page, "aapl", "1", "buy");
  await expect(message).toHaveText("Bought 1 AAPL at 190.50.");
  await expect(message).toHaveAttribute("data-tone", "success");

  expect(await publish(request, "AAPL", 190.5)).toBe(true);
  await trade(page, "AAPL", "51.5", "buy");
  await expect(message).toHaveText("Not enough cash to buy that much AAPL. Buy fewer shares.");
  await expect(message).toHaveAttribute("data-tone", "error");

  await trade(page, "AAPL", "0.5", "sell");
  await expect(message).toHaveText("Sold 0.5 AAPL at 190.50.");
  await trade(page, "AAPL", "0.5", "sell");
  await expect(message).toHaveText("Sold 0.5 AAPL at 190.50. Position closed.");
  await trade(page, "AAPL", "0.5", "sell");
  await expect(message).toHaveText("You hold no AAPL. Choose a ticker you own.");

  const listed = await (await request.get("/api/watchlist")).json();
  expect(listed.state_version).toBe(3);
});

test("a ticker that is not on the watchlist cannot be bought", async ({ page }) => {
  await page.goto("/");
  await trade(page, "PYPL", "1", "buy");
  await expect(page.getByTestId("trade-message")).toHaveText(
    "PYPL is not on the watchlist. Add it and wait for a quote.",
  );
});

test("Enter in the quantity field sends no trade", async ({ page }) => {
  const trades: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/portfolio/trade")) trades.push(r.url());
  });
  await page.goto("/");
  await page.getByTestId("trade-ticker").fill("AAPL");
  await page.getByTestId("trade-quantity").fill("1");
  await page.getByTestId("trade-quantity").press("Enter");
  await page.waitForTimeout(500);
  expect(trades).toEqual([]);
});
