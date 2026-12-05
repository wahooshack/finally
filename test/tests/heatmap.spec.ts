import { expect, test, type Page } from "@playwright/test";

/** Heatmap against the real backend (simulator, one shared database for the run). */

const panel = (page: Page) => page.getByRole("region", { name: "Heatmap", exact: true });

test.use({ viewport: { width: 1440, height: 900 } });

async function trade(page: Page, side: "buy" | "sell") {
  await page.getByTestId("trade-ticker").fill("AAPL");
  await page.getByTestId("trade-quantity").fill("1");
  await page.getByTestId(`trade-${side}`).click();
  await expect(page.getByTestId("trade-message")).toContainText(side === "buy" ? "Bought" : "Sold");
}

test("placeholder with no positions", async ({ page }) => {
  await page.route("**/api/portfolio", (route) =>
    route.fulfill({
      json: {
        state_version: 0,
        as_of: "2026-11-16T15:00:00.000Z",
        cash_balance: 10000,
        total_value: 10000,
        profit: 0,
        valuation_status: "fresh",
        positions: [],
      },
    }),
  );
  await page.goto("/");
  await expect(panel(page).getByText("No positions yet")).toBeVisible();
});

test("tile after a buy", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("watchlist-row-AAPL")).toBeVisible();
  await trade(page, "buy");
  const tile = panel(page).getByTestId("heatmap-tile-AAPL");
  await expect(tile).toBeVisible();
  await expect(tile).toContainText("AAPL");
  await expect(tile).toContainText("%");
  await expect(tile).toHaveAttribute("aria-label", /^AAPL 100% of holdings, P&L [+-]?\d+\.\d\d%$/);
  await trade(page, "sell");
  await expect(panel(page).getByText("No positions yet")).toBeVisible();
});
