import { expect, test } from "@playwright/test";

const TICKERS = ["AAPL", "GOOGL", "MSFT", "AMZN", "TSLA", "NVDA", "META", "JPM", "V", "NFLX"];
const PRICE = /^\d{1,3}(,\d{3})*\.\d{2}$/;
const SOURCE_TIME = /^\d{2}:\d{2}:\d{2}$/;

test("fresh start shows ten live tickers in order from one origin", async ({ page, baseURL }) => {
  const origins = new Set<string>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http")) origins.add(url.origin);
  });

  await page.goto("/");

  const rows = page.locator('[data-testid^="watchlist-row-"]');
  await expect(rows).toHaveCount(TICKERS.length);
  const order = await rows.evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-testid")!.replace("watchlist-row-", "")),
  );
  expect(order).toEqual(TICKERS);

  const prices = page.locator('[data-testid^="price-"]');
  for (const ticker of TICKERS) {
    await expect(page.getByTestId(`price-${ticker}`)).toHaveText(PRICE, { timeout: 15000 });
  }

  const before = (await prices.allTextContents()).join("|");
  await expect
    .poll(async () => (await prices.allTextContents()).join("|"), { timeout: 15000 })
    .not.toBe(before);

  expect([...origins]).toEqual([new URL(baseURL!).origin]);
});

test("a live page shows header states, fresh rows with source times and a price flash", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("connection-status")).toHaveText("Connected", { timeout: 15000 });
  await expect(page.getByTestId("feed-status")).toHaveText("Healthy Simulator", { timeout: 15000 });
  await expect(page.getByTestId("source-age")).not.toHaveText("--", { timeout: 15000 });

  for (const ticker of TICKERS) {
    await expect(page.getByTestId(`row-status-${ticker}`)).toHaveText("Fresh", { timeout: 15000 });
    await expect(page.getByTestId(`quote-time-${ticker}`)).toHaveText(SOURCE_TIME);
  }

  const flashed = await page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const observer = new MutationObserver((records) => {
          if (records.some((r) => (r.target as HTMLElement).dataset.flash)) resolve(true);
        });
        document
          .querySelectorAll('[data-testid^="price-"]')
          .forEach((cell) => observer.observe(cell, { attributes: true, attributeFilter: ["data-flash"] }));
        setTimeout(() => resolve(false), 15000);
      }),
  );
  expect(flashed).toBe(true);
});

test("health route, page assets and dark theme are served from the same origin", async ({
  page,
  request,
}) => {
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  const body = await health.json();
  expect(Object.keys(body).sort()).toEqual(["feed_status", "market_mode", "session_id", "status"]);
  expect(body.status).toBe("ok");

  await page.goto("/");
  const script = await page.locator("script[src]").first().getAttribute("src");
  expect((await request.get(script!)).status()).toBe(200);

  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(background).toBe("rgb(13, 17, 23)");
});
