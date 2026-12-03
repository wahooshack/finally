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
const rows = (page: Page) => page.locator('[data-testid^="watchlist-row-"]');

/** Buys one NFLX, selects its watchlist row and removes it from the watchlist while it is still held. */
async function holdSelectAndRemove(page: Page, request: APIRequestContext) {
  await page.goto("/");
  await expect(id(page, "connection-status")).toHaveText("Connected", { timeout: 15000 });
  await publish(request, "NFLX", 500);
  await expect(id(page, "price-NFLX")).toHaveText("500.00");
  await trade(page, "NFLX", "1", "buy");
  await expect(id(page, "position-row-NFLX")).toBeVisible();
  await id(page, "row-select-NFLX").click();
  await expect(id(page, "chart-ticker")).toHaveText("NFLX");
  await id(page, "watchlist-row-NFLX").hover();
  await id(page, "row-remove-NFLX").click();
  await expect(id(page, "watchlist-row-NFLX")).toHaveCount(0);
}

test.beforeEach(async ({ request }) => {
  await control(request, "reset");
});

test("a held ticker leaves the watchlist but keeps its position, stream and chart", async ({ page, request }) => {
  await holdSelectAndRemove(page, request);
  await expect(id(page, "watchlist-message")).toHaveText("NFLX removed. You still hold it.");
  await expect(id(page, "watchlist-announce")).toHaveText("NFLX removed from the watchlist. You still hold it.");
  await expect(id(page, "position-row-NFLX")).toBeVisible();
  await expect(id(page, "chart-ticker")).toHaveText("NFLX");

  await publish(request, "NFLX", 510);
  await expect(id(page, "position-price-NFLX")).toHaveText("510.00");
  await expect(id(page, "chart-ticker")).toHaveText("NFLX");
});

test("buying a held but unwatched ticker puts it back last without moving the chart", async ({ page, request }) => {
  await holdSelectAndRemove(page, request);
  await publish(request, "NFLX", 510);
  await expect(id(page, "position-price-NFLX")).toHaveText("510.00");

  await trade(page, "NFLX", "1", "buy");
  await expect(id(page, "trade-message")).toHaveText("Bought 1 NFLX at 510.00. Added to watchlist.");
  await expect(id(page, "watchlist-row-NFLX")).toBeVisible();
  const listed = await rows(page).evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
  expect(listed.at(-1)).toBe("watchlist-row-NFLX");
  await expect(id(page, "chart-ticker")).toHaveText("NFLX");
});

test("selling the last share of an unwatched selected ticker switches the chart at once", async ({ page, request }) => {
  await holdSelectAndRemove(page, request);
  await trade(page, "NFLX", "1", "sell");
  await expect(id(page, "trade-message")).toHaveText("Sold 1 NFLX at 500.00. Position closed.");
  await expect(id(page, "position-row-NFLX")).toHaveCount(0);
  await expect(id(page, "chart-ticker")).toHaveText("AAPL");
  await expect(id(page, "watchlist-announce")).toHaveText("Chart switched to AAPL.");
});
