import { expect, test } from "@playwright/test";

const TICKERS = ["AAPL", "GOOGL", "MSFT", "AMZN", "TSLA", "NVDA", "META", "JPM", "V", "NFLX"];
const PRICE = /^\d{1,3}(,\d{3})*\.\d{2}$/;

interface WatchlistRow {
  ticker: string;
  session_baseline: number | null;
}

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

test("a removed and re-added ticker goes to the end and keeps its session baseline", async ({
  page,
  request,
}) => {
  const api = async () => (await (await request.get("/api/watchlist")).json()).items as WatchlistRow[];
  const rowsLocator = page.locator('[data-testid^="watchlist-row-"]');
  await page.goto("/");
  await expect(rowsLocator).toHaveCount(TICKERS.length + 1);
  expect(await listed(page)).toContain("PYPL");

  const baseline = (await api()).find((item) => item.ticker === "PYPL")!.session_baseline!;
  const titleBefore = await page.getByTestId("row-change-PYPL").getAttribute("title");
  expect(titleBefore).toContain(baseline.toFixed(2));
  const priceBefore = Number((await page.getByTestId("price-PYPL").textContent())!.replaceAll(",", ""));

  await page.getByTestId("watchlist-add-input").fill("zzz");
  await page.getByTestId("watchlist-add-input").press("Enter");
  await expect(page.getByTestId("watchlist-row-ZZZ")).toBeVisible();
  await page.getByTestId("watchlist-row-PYPL").hover();
  await page.getByTestId("row-remove-PYPL").click();
  await expect(page.getByTestId("watchlist-row-PYPL")).toHaveCount(0);
  expect((await api()).map((item) => item.ticker)).not.toContain("PYPL");

  await page.getByTestId("watchlist-add-input").fill("pypl");
  await page.getByTestId("watchlist-add-input").press("Enter");
  await expect(page.getByTestId("watchlist-row-PYPL")).toBeVisible();
  expect(await listed(page)).toEqual([...TICKERS, "ZZZ", "PYPL"]);

  const price = page.getByTestId("price-PYPL");
  await expect(price).toHaveText(PRICE, { timeout: 15000 });
  const items = await api();
  const again = items.find((item) => item.ticker === "PYPL")!;
  expect(items.at(-1)!.ticker).toBe("PYPL");
  expect(again.session_baseline).toBe(baseline);
  const priceAfter = Number((await price.textContent())!.replaceAll(",", ""));
  expect(Math.abs(priceAfter / priceBefore - 1)).toBeLessThan(0.1);
  await expect(page.getByTestId("row-change-PYPL")).toHaveAttribute("title", titleBefore!);

  for (const extra of ["PYPL", "ZZZ"]) {
    await page.getByTestId(`watchlist-row-${extra}`).hover();
    await page.getByTestId(`row-remove-${extra}`).click();
    await expect(page.getByTestId(`watchlist-row-${extra}`)).toHaveCount(0);
  }
  expect((await api()).map((item) => item.ticker)).toEqual(TICKERS);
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
