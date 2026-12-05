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
  await expect(message.locator('[role="status"]')).toHaveText("Bought 1 AAPL at 190.50.");

  expect(await publish(request, "AAPL", 190.5)).toBe(true);
  await trade(page, "AAPL", "51.5", "buy");
  await expect(message).toHaveText("Not enough cash to buy that much AAPL. Buy fewer shares.");
  await expect(message).toHaveAttribute("data-tone", "error");
  await expect(message.locator('[role="alert"]')).toHaveText("Not enough cash to buy that much AAPL. Buy fewer shares.");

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
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/portfolio/trade") trades.push(r.url());
  });
  await page.goto("/");
  await page.getByTestId("trade-ticker").fill("AAPL");
  await page.getByTestId("trade-quantity").fill("1");
  await page.getByTestId("trade-quantity").press("Enter");
  await page.waitForTimeout(500);
  expect(trades).toEqual([]);
});

const message = (page: Page) => page.getByTestId("trade-message");
const buy = (page: Page) => page.getByTestId("trade-buy");

/** Counts the browser's trade requests; `ids` holds each request_id in order. */
function watchTrades(page: Page) {
  const ids: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/portfolio/trade") ids.push(r.postDataJSON().request_id);
  });
  return ids;
}

test.describe("validation", () => {
  const cases = [
    { name: "an empty ticker", ticker: "", quantity: "1", text: "Enter a ticker.", field: "trade-ticker" },
    { name: "an empty quantity", ticker: "PYPL", quantity: "", text: "Enter a quantity.", field: "trade-quantity" },
    {
      name: "an exponent",
      ticker: "PYPL",
      quantity: "1e5",
      text: "Quantity must be a number above 0.",
      field: "trade-quantity",
    },
    {
      name: "a quantity above the cap",
      ticker: "PYPL",
      quantity: "2000000000000",
      text: "Quantity is at most 1,000,000,000,000.",
      field: "trade-quantity",
    },
  ];
  for (const { name, ticker, quantity, text, field } of cases) {
    test(`${name} shows its message and sends nothing`, async ({ page }) => {
      const sent = watchTrades(page);
      await page.goto("/");
      await page.getByTestId("trade-ticker").fill(ticker);
      await page.getByTestId("trade-quantity").fill(quantity);
      await buy(page).click();
      await expect(message(page)).toHaveText(text);
      await expect(message(page)).toHaveAttribute("data-tone", "error");
      await expect(page.getByTestId(field)).toHaveAttribute("aria-invalid", "true");
      await page.waitForTimeout(300);
      expect(sent).toEqual([]);
    });
  }
});

test("a pending trade disables every control, shows Buying and sends nothing more", async ({ page, request }) => {
  await openWithQuote(page, request);
  const sent = watchTrades(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/portfolio/trade", async (route) => {
    await held;
    await route.continue();
  });

  await page.getByTestId("trade-ticker").fill("AAPL");
  await page.getByTestId("trade-quantity").fill("1");
  await buy(page).click();

  await expect(message(page)).toHaveText("Buying AAPL");
  await expect(message(page)).toHaveAttribute("data-tone", "pending");
  for (const side of ["buy", "sell"]) {
    await expect(page.getByTestId(`trade-${side}`)).toHaveAttribute("aria-disabled", "true");
  }
  await expect(page.getByTestId("trade-ticker")).toHaveJSProperty("readOnly", true);
  await expect(page.getByTestId("trade-quantity")).toHaveJSProperty("readOnly", true);
  await expect(page.getByRole("group", { name: "Trade" })).toHaveAttribute("aria-busy", "true");

  await buy(page).evaluate((el) => el.click());
  await page.waitForTimeout(300);
  expect(sent).toHaveLength(1);

  release();
  await expect(message(page)).toHaveText("Bought 1 AAPL at 190.50.");
  await expect(page.getByTestId("trade-quantity")).toHaveValue("");
  await expect(page.getByTestId("trade-ticker")).toHaveValue("AAPL");
  await expect(buy(page)).toBeFocused();
});

test("a response lost after the commit is resent with the same ID and fills once", async ({ page, request }) => {
  await openWithQuote(page, request);
  const seen: string[] = [];
  await page.route("**/api/portfolio/trade", async (route) => {
    const body = route.request().postDataJSON();
    seen.push(body.request_id);
    if (seen.length > 1) return route.continue();
    const replay = await request.post("/api/portfolio/trade", { data: body });
    expect(replay.status()).toBe(200);
    await route.abort();
  });

  await trade(page, "AAPL", "1", "buy");
  await expect(message(page)).toHaveText("Bought 1 AAPL at 190.50.");
  expect(seen).toHaveLength(2);
  expect(seen[1]).toBe(seen[0]);

  const portfolio = await (await request.get("/api/portfolio")).json();
  expect(portfolio.positions).toHaveLength(1);
  expect(portfolio.positions[0]).toMatchObject({ ticker: "AAPL", quantity: 1 });
});

test("a stale quote pauses trading with its age", async ({ page, request }) => {
  await openWithQuote(page, request);
  const sent = watchTrades(page);
  await control(request, "clock", { advance: 61 });

  await page.getByTestId("trade-ticker").fill("AAPL");
  await expect(buy(page)).toHaveAttribute("aria-disabled", "true", { timeout: 5000 });
  await expect(message(page)).toHaveText(/^AAPL quote is stale\. Trading paused\. Quote age \d+[smhd]\.$/);
  await expect(message(page)).toHaveAttribute("data-tone", "info");
  await page.getByTestId("trade-quantity").fill("1");
  await buy(page).evaluate((el) => el.click());
  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
});

test("a watched ticker with no quote pauses trading", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("trade-ticker").fill("MSFT");
  await expect(message(page)).toHaveText("No MSFT quote yet. Trading paused.");
  await expect(buy(page)).toHaveAttribute("aria-disabled", "true");
});

test("an untracked ticker stays enabled and gets the server's reason", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("trade-ticker").fill("PYPL");
  await expect(buy(page)).toHaveAttribute("aria-disabled", "false");
  await trade(page, "PYPL", "1", "buy");
  await expect(message(page)).toHaveText("PYPL is not on the watchlist. Add it and wait for a quote.");
});
