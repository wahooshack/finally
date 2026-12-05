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

async function accepted(request: APIRequestContext, ticker: string, price: number) {
  await expect.poll(() => publish(request, ticker, price), { timeout: 15000 }).toBe(true);
}

async function buy(request: APIRequestContext, ticker: string, quantity: number) {
  const response = await request.post("/api/portfolio/trade", {
    data: { request_id: crypto.randomUUID(), ticker, side: "buy", quantity },
  });
  expect(response.status()).toBe(200);
}

async function open(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("connection-status")).toHaveText("Connected", { timeout: 15000 });
}

const total = (page: Page) => page.getByTestId("header-total");
const cash = (page: Page) => page.getByTestId("header-cash");

test.beforeEach(async ({ request }) => {
  await control(request, "reset");
});

test("a fresh start shows cash and total as real text without an aria-label", async ({ page }) => {
  await open(page);
  await expect(total(page)).toHaveText("$10,000.00");
  await expect(cash(page)).toHaveText("$10,000.00");
  await expect(total(page)).not.toHaveAttribute("aria-label", /.*/);
  await expect(cash(page)).not.toHaveAttribute("aria-label", /.*/);
});

test("total follows the streamed price while cash waits for a portfolio response", async ({
  page,
  request,
}) => {
  await open(page);
  await accepted(request, "AAPL", 190.5);
  await buy(request, "AAPL", 1);
  await page.reload();

  await expect(cash(page)).toHaveText("$9,809.50");
  await expect(total(page)).toHaveText("$10,000.00");

  await accepted(request, "AAPL", 200);
  await expect(total(page)).toHaveText("$10,009.50");
  await expect(cash(page)).toHaveText("$9,809.50");
});

test("total goes blank with a spoken reason when a holding is no longer fresh", async ({
  page,
  request,
}) => {
  await open(page);
  await accepted(request, "AAPL", 190.5);
  await buy(request, "AAPL", 1);
  await page.reload();
  await expect(total(page)).toHaveText("$10,000.00");

  await control(request, "clock", { advance: 61 });
  const reason = "not available, a holding has no fresh quote";
  await expect(total(page).locator(".sr-only")).toHaveText(reason, { timeout: 5000 });
  await expect(total(page).locator('[aria-hidden="true"]')).toHaveText("--");
  await expect(total(page)).toHaveAttribute("title", reason);
  await expect(cash(page)).toHaveText("$9,809.50");
});

test("a held ticker removed from the watchlist keeps feeding the total", async ({
  page,
  request,
}) => {
  await open(page);
  await accepted(request, "NFLX", 250);
  await buy(request, "NFLX", 1);
  const removed = await request.delete(`/api/watchlist/NFLX?request_id=${crypto.randomUUID()}`);
  expect(removed.status()).toBe(200);
  await page.reload();

  await expect(page.getByTestId("watchlist-row-AAPL")).toBeVisible();
  await expect(page.getByTestId("watchlist-row-NFLX")).toHaveCount(0);
  await accepted(request, "NFLX", 300);
  await expect(total(page)).toHaveText("$10,050.00");
});
