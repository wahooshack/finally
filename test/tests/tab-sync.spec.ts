import { expect, test, type Page } from "@playwright/test";
import type { FeedEvent } from "../../frontend/lib/types";
import { count, gate, installFakeServer, type FakeServer } from "./fake-server";
import { emit, quote, TEN } from "./fake-stream";

const SESSION = "00000000-0000-4000-8000-000000000001";
const T0 = "2026-11-16T15:00:00.000Z";
const NOW = "2026-11-16T15:00:10.000Z";
const OTHER_TAB = "Watchlist updated in another tab.";

const id = (page: Page, testId: string) => page.getByTestId(testId);
const rows = (page: Page) => page.locator('[data-testid^="watchlist-row-"]');

function feedEvent(version: number, overrides: Partial<FeedEvent> = {}): FeedEvent {
  return {
    feed_status: "healthy",
    market_mode: "simulator",
    session_id: SESSION,
    state_version: version,
    chat_revision: 0,
    ...overrides,
  };
}

async function openClocked(page: Page): Promise<FakeServer> {
  await page.clock.install({ time: new Date(T0) });
  const server = await installFakeServer(page, TEN);
  await page.goto("/");
  await expect(id(page, "watchlist-row-AAPL")).toBeVisible();
  await page.clock.pauseAt(new Date(NOW));
  return server;
}

async function connect(page: Page) {
  await emit(page, "open");
  await emit(page, "feed_status", feedEvent(1));
}

/** Another tab committed a list: change the fake server, then deliver the feed_status that reveals it. */
async function otherTab(page: Page, server: FakeServer, tickers: string[]) {
  server.tickers = tickers;
  server.version += 1;
  await emit(page, "feed_status", feedEvent(server.version));
}

test("a ticker added in another tab appears at the end, quietly", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 560 });
  const server = await openClocked(page);
  await connect(page);
  await id(page, "row-select-MSFT").click();
  await id(page, "watchlist-add-input").fill("a1");
  await id(page, "watchlist-add-button").click();
  await expect(id(page, "watchlist-message")).toHaveText("Tickers are 1 to 10 letters or dots.");
  await id(page, "watchlist-add-input").focus();

  await otherTab(page, server, [...TEN, "NVO"]);

  await expect(rows(page).last()).toHaveAttribute("data-testid", "watchlist-row-NVO");
  await expect(id(page, "price-NVO")).toHaveText("Waiting");
  await expect(id(page, "watchlist-announce")).toHaveText(OTHER_TAB);
  expect(await id(page, "watchlist-list").evaluate((el) => el.scrollTop)).toBe(0);
  await expect(id(page, "watchlist-row-MSFT")).toHaveAttribute("data-selected", "true");
  await expect(id(page, "watchlist-add-input")).toHaveValue("A1");
  await expect(id(page, "watchlist-add-input")).toBeFocused();
  await expect(id(page, "watchlist-message")).toHaveText("Tickers are 1 to 10 letters or dots.");
  await expect(id(page, "watchlist-list")).toHaveAttribute("data-state-version", "2");
});

test("an unselected ticker removed in another tab disappears and the chart stays", async ({ page }) => {
  const server = await openClocked(page);
  await connect(page);
  await expect(id(page, "chart-ticker")).toHaveText("AAPL");

  await otherTab(page, server, TEN.filter((ticker) => ticker !== "TSLA"));

  await expect(id(page, "watchlist-row-TSLA")).toHaveCount(0);
  await expect(rows(page)).toHaveCount(9);
  await expect(id(page, "chart-ticker")).toHaveText("AAPL");
  await expect(id(page, "watchlist-announce")).toHaveText(OTHER_TAB);
  await expect(id(page, "watchlist-message")).toHaveText("");
});

test("the selected ticker removed in another tab falls back, says so and follows the focus rule", async ({ page }) => {
  const server = await openClocked(page);
  await connect(page);
  await id(page, "row-select-MSFT").click();
  await expect(id(page, "chart-ticker")).toHaveText("MSFT");
  await expect(id(page, "row-select-MSFT")).toBeFocused();

  await otherTab(page, server, TEN.filter((ticker) => ticker !== "MSFT"));

  await expect(id(page, "watchlist-row-MSFT")).toHaveCount(0);
  await expect(id(page, "watchlist-row-AAPL")).toHaveAttribute("data-selected", "true");
  await expect(id(page, "chart-ticker")).toHaveText("AAPL");
  await expect(id(page, "watchlist-message")).toHaveText("MSFT was removed in another tab.");
  await expect(id(page, "watchlist-message")).toHaveAttribute("data-tone", "info");
  await expect(id(page, "watchlist-announce")).toHaveText("MSFT was removed from the watchlist in another tab.");
  await expect(id(page, "row-select-AMZN")).toBeFocused();
});

test("added then removed elsewhere before this tab refetches never shows the row", async ({ page }) => {
  const server = await openClocked(page);
  await connect(page);
  await page.evaluate(() => {
    const flags = window as unknown as { sawNvo: boolean };
    flags.sawNvo = false;
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="watchlist-row-NVO"]')) flags.sawNvo = true;
    }).observe(document.body, { childList: true, subtree: true });
  });

  const held = gate();
  server.script.GET.push({
    hold: held.promise,
    json: { state_version: 2, feed_status: "healthy", items: [...TEN, "NVO"].map((ticker) => quote(ticker)) },
  });
  server.version = 2;
  await emit(page, "feed_status", feedEvent(2));
  await expect.poll(() => count(server, "GET")).toBe(2);

  server.version = 3;
  await emit(page, "feed_status", feedEvent(3));
  await expect(id(page, "watchlist-list")).toHaveAttribute("data-state-version", "3");
  held.open();
  await page.clock.runFor(100);

  await expect(id(page, "watchlist-list")).toHaveAttribute("data-state-version", "3");
  await expect(id(page, "watchlist-row-NVO")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { sawNvo: boolean }).sawNvo)).toBe(false);
});

test("an own remove of a ticker already removed elsewhere ends in the already-removed message", async ({ page }) => {
  const server = await openClocked(page);
  await connect(page);
  server.tickers = TEN.filter((ticker) => ticker !== "TSLA");
  server.version = 2;

  await id(page, "row-select-TSLA").focus();
  await id(page, "row-remove-TSLA").click();

  await expect(id(page, "watchlist-message")).toHaveText("TSLA was already removed.");
  await expect(id(page, "watchlist-row-TSLA")).toHaveCount(0);
  await expect(id(page, "watchlist-announce")).toHaveText("");
});

test("a reconnect with the same session and a higher version refetches; an equal one does not", async ({ page }) => {
  const server = await openClocked(page);
  await connect(page);
  const gets = count(server, "GET");

  await emit(page, "error");
  await emit(page, "open");
  await emit(page, "feed_status", feedEvent(1));
  await page.clock.runFor(100);
  expect(count(server, "GET")).toBe(gets);

  server.tickers = [...TEN, "NVO"];
  server.version = 4;
  await emit(page, "error");
  await emit(page, "open");
  await emit(page, "feed_status", feedEvent(4));

  await expect(id(page, "watchlist-row-NVO")).toBeVisible();
  expect(count(server, "GET")).toBe(gets + 1);
  await expect(id(page, "restart-notice")).toHaveCount(0);

  await emit(page, "feed_status", feedEvent(3));
  await page.clock.runFor(100);
  expect(count(server, "GET")).toBe(gets + 1);
});
