import { expect, test, type APIRequestContext } from "@playwright/test";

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

async function add(page: import("@playwright/test").Page, ticker: string) {
  const input = page.getByTestId("watchlist-add-input");
  await input.fill(ticker);
  await input.press("Enter");
  await expect(page.getByTestId(`watchlist-row-${ticker}`)).toBeVisible();
}

test.beforeEach(async ({ request }) => {
  await control(request, "reset");
});

test("a new ticker waits without a quote and shows its price once one arrives", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("connection-status")).toHaveText("Connected", { timeout: 15000 });
  await add(page, "PYPL");

  await expect(page.getByTestId("price-PYPL")).toHaveText("Waiting");
  await expect(page.getByTestId("row-status-PYPL")).toHaveText("Unavailable");
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("price-PYPL")).toHaveText("Waiting");

  await expect.poll(() => publish(request, "PYPL", 71.25), { timeout: 15000 }).toBe(true);
  await expect(page.getByTestId("price-PYPL")).toHaveText("71.25");
  await expect(page.getByTestId("row-status-PYPL")).toHaveText("Fresh");
});

test("a failed subscription degrades the feed, keeps the ticker and heals by itself", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("feed-status")).toHaveText("Healthy Simulator", { timeout: 15000 });

  await control(request, "subscriptions", { fail: true });
  await add(page, "DIS");

  const listed = await (await request.get("/api/watchlist")).json();
  expect(listed.items.map((item: { ticker: string }) => item.ticker)).toContain("DIS");
  await expect(page.getByTestId("feed-status")).toHaveText("Degraded Simulator", { timeout: 5000 });
  expect(await publish(request, "DIS", 99.5)).toBe(false);
  await expect(page.getByTestId("price-DIS")).toHaveText("Waiting");

  await control(request, "subscriptions", { fail: false });
  await expect(page.getByTestId("feed-status")).toHaveText("Healthy Simulator", { timeout: 10000 });
  await expect.poll(() => publish(request, "DIS", 99.5), { timeout: 10000 }).toBe(true);
  await expect(page.getByTestId("price-DIS")).toHaveText("99.50");

  await page.reload();
  await expect(page.getByTestId("watchlist-row-DIS")).toBeVisible();
});

test("a quote turns Stale after 61 seconds and Fresh again when republished", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("connection-status")).toHaveText("Connected", { timeout: 15000 });

  expect(await publish(request, "AAPL", 190.5)).toBe(true);
  await expect(page.getByTestId("row-status-AAPL")).toHaveText("Fresh");

  await control(request, "clock", { advance: 61 });
  await expect(page.getByTestId("row-status-AAPL")).toHaveText("Stale", { timeout: 5000 });

  expect(await publish(request, "AAPL", 191.25)).toBe(true);
  await expect(page.getByTestId("row-status-AAPL")).toHaveText("Fresh", { timeout: 5000 });
  await expect(page.getByTestId("price-AAPL")).toHaveText("191.25");
});
