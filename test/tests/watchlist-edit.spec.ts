import { expect, test } from "@playwright/test";

const TICKERS = ["AAPL", "GOOGL", "MSFT", "AMZN", "TSLA", "NVDA", "META", "JPM", "V", "NFLX"];
const PRICE = /^\d{1,3}(,\d{3})*\.\d{2}$/;

async function listed(page: import("@playwright/test").Page): Promise<string[]> {
  return page
    .locator('[data-testid^="watchlist-row-"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")!.replace("watchlist-row-", "")));
}

test("adding a ticker shows its row at the end, streams, and survives a reload", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.locator('[data-testid^="watchlist-row-"]')).toHaveCount(TICKERS.length);
  const before = await (await request.get("/api/watchlist")).json();

  const input = page.getByTestId("watchlist-add-input");
  await input.fill("pypl");
  await expect(input).toHaveValue("PYPL");
  await input.press("Enter");

  await expect(page.locator('[data-testid^="watchlist-row-"]')).toHaveCount(TICKERS.length + 1);
  expect(await listed(page)).toEqual([...TICKERS, "PYPL"]);
  await expect(input).toHaveValue("");

  const price = page.getByTestId("price-PYPL");
  await expect(price).toHaveText(PRICE, { timeout: 15000 });
  const first = await price.textContent();
  await expect.poll(async () => price.textContent(), { timeout: 15000 }).not.toBe(first);

  const after = await (await request.get("/api/watchlist")).json();
  expect(after.items.at(-1).ticker).toBe("PYPL");
  expect(after.state_version).toBe(before.state_version + 1);

  await page.reload();
  await expect(page.locator('[data-testid^="watchlist-row-"]')).toHaveCount(TICKERS.length + 1);
  expect(await listed(page)).toEqual([...TICKERS, "PYPL"]);
});

test("a foreign origin cannot add a ticker", async ({ request }) => {
  const before = await (await request.get("/api/watchlist")).json();

  const response = await request.post("/api/watchlist", {
    headers: { Origin: "http://evil.test" },
    data: { request_id: crypto.randomUUID(), ticker: "ZZZZ" },
  });
  expect(response.status()).toBe(403);

  const after = await (await request.get("/api/watchlist")).json();
  expect(after.items.map((item: { ticker: string }) => item.ticker)).toEqual(
    before.items.map((item: { ticker: string }) => item.ticker),
  );
  expect(after.state_version).toBe(before.state_version);
});
