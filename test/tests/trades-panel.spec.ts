import { expect, test, type Page } from "@playwright/test";

/** Trade history against the real backend (simulator, one shared database for the run). */

const panel = (page: Page) => page.getByRole("region", { name: "Trades", exact: true });

test.use({ viewport: { width: 1440, height: 900 } });

async function trade(page: Page, side: "Buy" | "Sell") {
  await page.getByTestId("trade-ticker").fill("AAPL");
  await page.getByTestId("trade-quantity").fill("1");
  await page.getByTestId(`trade-${side.toLowerCase()}`).click();
  await expect(page.getByTestId("trade-message")).toContainText(side === "Buy" ? "Bought" : "Sold");
}

test("placeholder before first trade", async ({ page }) => {
  await page.route("**/api/portfolio/trades", (route) => route.fulfill({ json: { state_version: 0, trades: [] } }));
  await page.goto("/");
  await expect(panel(page).getByText("No trades yet")).toBeVisible();
});

test("buy then sell list newest first", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("watchlist-row-AAPL")).toBeVisible();
  await trade(page, "Buy");
  await trade(page, "Sell");
  const rows = panel(page).locator("tbody tr");
  await expect(rows.nth(0)).toContainText("Sell");
  await expect(rows.nth(1)).toContainText("Buy");
  for (const i of [0, 1]) {
    await expect(rows.nth(i)).toContainText("AAPL");
    await expect(rows.nth(i)).toContainText(/\d\d:\d\d:\d\d/);
    await expect(rows.nth(i)).toContainText("$");
  }
  await expect(panel(page).getByRole("columnheader")).toHaveText(["Time", "Ticker", "Side", "Qty", "Price", "Total"]);
});
