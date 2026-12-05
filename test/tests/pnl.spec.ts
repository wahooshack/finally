import { expect, test, type Page } from "@playwright/test";

/** P&L chart against the real backend: the startup snapshot gives at least one point. */

const panel = (page: Page) => page.getByRole("region", { name: "P&L", exact: true });

test.use({ viewport: { width: 1440, height: 900 } });

test("pnl shows the start line and a point", async ({ page }) => {
  await page.goto("/");
  await expect(panel(page).locator("canvas").first()).toBeVisible();
  await expect(panel(page).getByTestId("pnl-chart")).toHaveAttribute("data-point-count", /^[1-9]\d*$/);
  await expect(page.getByTestId("pnl-profit")).toHaveText(/^Profit ((\+|-)?\$[\d,.]+|--)$/);
});

test("collecting history placeholder when every point is null", async ({ page }) => {
  await page.route("**/api/portfolio/history", (route) =>
    route.fulfill({
      json: {
        metric: "total_value",
        currency: "USD",
        initial_balance: 10000,
        points: [
          {
            id: "a",
            recorded_at: "2026-11-16T15:00:00.000Z",
            session_id: "s",
            market_mode: "simulator",
            state_version: 0,
            total_value: null,
            valuation_status: "unavailable",
          },
        ],
      },
    }),
  );
  await page.goto("/");
  await expect(panel(page).getByText("Collecting history")).toBeVisible();
  await expect(page.getByTestId("pnl-profit")).toHaveText("Profit --");
});
