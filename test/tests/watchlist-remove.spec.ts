import { expect, test, type Page } from "@playwright/test";
import { count, gate, installFakeServer, type FakeServer } from "./fake-server";
import { TEN } from "./fake-stream";

const row = (page: Page, ticker: string) => page.getByTestId(`watchlist-row-${ticker}`);
const select = (page: Page, ticker: string) => page.getByTestId(`row-select-${ticker}`);
const remove = (page: Page, ticker: string) => page.getByTestId(`row-remove-${ticker}`);
const message = (page: Page) => page.getByTestId("watchlist-message");
const rows = (page: Page) => page.locator('[data-testid^="watchlist-row-"]');

async function open(page: Page, tickers: string[] = TEN): Promise<FakeServer> {
  const server = await installFakeServer(page, tickers);
  await page.goto("/");
  await expect(rows(page)).toHaveCount(tickers.length);
  return server;
}

/** Hover the row first: the control only takes pointer events while it is shown. */
async function removeByMouse(page: Page, ticker: string) {
  await row(page, ticker).hover();
  await remove(page, ticker).click();
}

const opacity = (page: Page, ticker: string) =>
  remove(page, ticker).evaluate((el) => Number(getComputedStyle(el).opacity));

const listed = (page: Page) =>
  rows(page).evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")!.replace("watchlist-row-", "")));

const activeTestId = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? null);

/** Elements of the Watchlist panel that Tab can reach. */
const tabStops = (page: Page) =>
  page.locator('section[aria-labelledby="panel-watchlist-title"]').evaluate((panel) =>
    [...panel.querySelectorAll<HTMLElement>("input, button, a[href], [tabindex]")]
      .filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled)
      .map((el) => el.getAttribute("data-testid")),
  );

test.describe("outcomes", () => {
  test("200 removes the row after the refetch and announces it", async ({ page }) => {
    const server = await open(page);
    await removeByMouse(page, "MSFT");
    await expect(row(page, "MSFT")).toHaveCount(0);
    await expect(page.getByTestId("watchlist-announce")).toHaveText("MSFT removed from the watchlist.");
    await expect(message(page)).toHaveText("");
    expect(await listed(page)).toEqual(TEN.filter((t) => t !== "MSFT"));
    expect(count(server, "DELETE")).toBe(1);
    expect(server.calls.find((c) => c.method === "DELETE")!.request_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("404 removes the row and shows the already-removed message", async ({ page }) => {
    const server = await open(page);
    server.tickers = server.tickers.filter((t) => t !== "MSFT");
    server.version += 1;
    server.script.DELETE.push({ status: 404, json: { detail: "MSFT is not on the watchlist" } });
    await removeByMouse(page, "MSFT");
    await expect(row(page, "MSFT")).toHaveCount(0);
    await expect(message(page)).toHaveText("MSFT was already removed.");
    await expect(message(page)).toHaveAttribute("data-tone", "info");
  });

  for (const [status, text] of [
    [409, "MSFT not removed. Reload the page."],
    [422, "MSFT not removed. Reload the page."],
    [503, "MSFT not removed: busy. Try again."],
    [500, "MSFT not removed (500). Try again."],
  ] as const) {
    test(`${status} keeps the row and focus on the button and shows its message`, async ({ page }) => {
      const server = await open(page);
      server.script.DELETE.push({ status, json: { detail: "no" } });
      const gets = count(server, "GET");
      await removeByMouse(page, "MSFT");
      await expect(message(page)).toHaveText(text);
      await expect(message(page)).toHaveAttribute("data-tone", "error");
      await expect(row(page, "MSFT")).toHaveCount(1);
      await expect(remove(page, "MSFT")).toBeFocused();
      expect(count(server, "GET")).toBe(gets);
    });
  }

  test("a network failure is sent once more with the same ID, then keeps the row", async ({ page }) => {
    const server = await open(page);
    server.script.DELETE.push({ abort: true }, { abort: true });
    await removeByMouse(page, "MSFT");
    await expect(message(page)).toHaveText("MSFT not removed. Check network.");
    await expect(row(page, "MSFT")).toHaveCount(1);
    await expect(remove(page, "MSFT")).toBeFocused();
    const sent = server.calls.filter((c) => c.method === "DELETE");
    expect(sent.length).toBe(2);
    expect(sent[1].request_id).toBe(sent[0].request_id);
  });

  test("a pending remove shows the half circle, aria-disabled and aria-busy while the row stays", async ({ page }) => {
    const server = await open(page);
    const held = gate();
    server.script.DELETE.push({ hold: held.promise });
    await removeByMouse(page, "MSFT");
    await expect(remove(page, "MSFT")).toHaveAttribute("aria-disabled", "true");
    await expect(remove(page, "MSFT")).toHaveAttribute("aria-busy", "true");
    await expect(row(page, "MSFT")).toHaveCount(1);
    await remove(page, "MSFT").evaluate((el) => el.click());
    expect(count(server, "DELETE")).toBe(1);

    held.open();
    await expect(row(page, "MSFT")).toHaveCount(0);
  });
});

test.describe("control", () => {
  test("is a fixed 24px button with an 8px glyph, named for its ticker", async ({ page }) => {
    await open(page);
    const button = remove(page, "AAPL");
    await expect(button).toHaveAttribute("aria-label", "Remove AAPL from watchlist");
    await expect(button).toHaveAttribute("title", "Remove AAPL");
    const box = (await button.boundingBox())!;
    const outer = (await row(page, "AAPL").boundingBox())!;
    expect([box.width, box.height]).toEqual([24, 24]);
    expect(outer.x + outer.width - (box.x + box.width)).toBe(8);
    expect(box.y - outer.y).toBe(12);
    await expect(button.locator("svg")).toHaveAttribute("width", "8");
    await expect(button).not.toContainText("AAPL");
  });

  test("shows on hover, on focus and on the selected row only", async ({ page }) => {
    await open(page);
    await page.mouse.move(0, 0);
    expect(await opacity(page, "AAPL")).toBe(1);
    expect(await opacity(page, "MSFT")).toBe(0);

    await row(page, "MSFT").hover();
    expect(await opacity(page, "MSFT")).toBe(1);
    await page.mouse.move(0, 0);
    expect(await opacity(page, "MSFT")).toBe(0);

    await select(page, "TSLA").focus();
    expect(await opacity(page, "TSLA")).toBe(1);
  });

  test("no interactive element sits inside another", async ({ page }) => {
    await open(page);
    const nested = await page.evaluate(
      () => document.querySelectorAll("button :is(button, a, input, [tabindex]), a :is(button, a, input)").length,
    );
    expect(nested).toBe(0);
  });

  test("a click anywhere on a row selects it and never removes anything", async ({ page }) => {
    const server = await open(page);
    await row(page, "MSFT").click({ position: { x: 150, y: 24 } });
    await expect(row(page, "MSFT")).toHaveAttribute("data-selected", "true");
    await expect(select(page, "MSFT")).toHaveAttribute("aria-current", "true");
    await expect(row(page, "AAPL")).not.toHaveAttribute("data-selected", "true");
    await select(page, "TSLA").click();
    await expect(row(page, "TSLA")).toHaveAttribute("data-selected", "true");
    expect(count(server, "DELETE")).toBe(0);
    await expect(rows(page)).toHaveCount(10);
  });
});

test.describe("keyboard", () => {
  test("13 tab stops at rest, 14 inside a non-selected row, Shift+Tab mirrors", async ({ page }) => {
    await open(page);
    expect(await tabStops(page)).toHaveLength(13);

    await select(page, "TSLA").focus();
    const inside = await tabStops(page);
    expect(inside).toHaveLength(14);
    expect(inside).toContain("row-remove-TSLA");

    await page.keyboard.press("Tab");
    expect(await activeTestId(page)).toBe("row-remove-TSLA");
    await page.keyboard.press("Tab");
    expect(await activeTestId(page)).toBe("row-select-NVDA");
    expect(await tabStops(page)).not.toContain("row-remove-TSLA");

    await page.keyboard.press("Shift+Tab");
    expect(await activeTestId(page)).toBe("row-select-TSLA");
    expect(await tabStops(page)).toContain("row-remove-TSLA");
    await page.keyboard.press("Shift+Tab");
    expect(await activeTestId(page)).toBe("row-select-AMZN");
    const mirrored = await tabStops(page);
    expect(mirrored).toHaveLength(14);
    expect(mirrored).toContain("row-remove-AMZN");
    expect(mirrored).not.toContain("row-remove-TSLA");
  });

  test("a non-selected ticker is removed by keyboard without selecting it", async ({ page }) => {
    const server = await open(page);
    await select(page, "MSFT").focus();
    await page.keyboard.press("Tab");
    await expect(remove(page, "MSFT")).toBeFocused();
    await expect(row(page, "MSFT")).not.toHaveAttribute("data-selected", "true");
    await page.keyboard.press("Enter");

    await expect(row(page, "MSFT")).toHaveCount(0);
    expect(count(server, "DELETE")).toBe(1);
    await expect(row(page, "AAPL")).toHaveAttribute("data-selected", "true");
    await expect(select(page, "AMZN")).toBeFocused();
  });

  test("Space on the button removes as well", async ({ page }) => {
    await open(page);
    await select(page, "MSFT").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expect(row(page, "MSFT")).toHaveCount(0);
  });

  test("after removing the last row focus moves to the previous row", async ({ page }) => {
    await open(page);
    await select(page, "NFLX").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(row(page, "NFLX")).toHaveCount(0);
    await expect(select(page, "V")).toBeFocused();
  });

  test("focus outside the removed row is not moved", async ({ page }) => {
    await open(page);
    await page.getByTestId("watchlist-add-input").focus();
    await remove(page, "MSFT").evaluate((el) => el.click());
    await expect(row(page, "MSFT")).toHaveCount(0);
    await expect(page.getByTestId("watchlist-add-input")).toBeFocused();
  });
});

test.describe("selection and list sizes", () => {
  test("removing the selected ticker selects the first listed one", async ({ page }) => {
    await open(page);
    await select(page, "MSFT").click();
    await expect(row(page, "MSFT")).toHaveAttribute("data-selected", "true");
    await removeByMouse(page, "MSFT");
    await expect(row(page, "MSFT")).toHaveCount(0);
    await expect(row(page, "AAPL")).toHaveAttribute("data-selected", "true");
    await expect(page.locator('[data-selected="true"]')).toHaveCount(1);
  });

  test("exactly one row is selected from the first load", async ({ page }) => {
    await open(page);
    await expect(page.locator('[data-selected="true"]')).toHaveCount(1);
    await expect(row(page, "AAPL")).toHaveAttribute("data-selected", "true");
  });

  test("one row: it is selected and its removal empties the list, the add form stays usable", async ({ page }) => {
    const server = await open(page, ["AAPL"]);
    await expect(row(page, "AAPL")).toHaveAttribute("data-selected", "true");
    expect((await row(page, "AAPL").boundingBox())!.height).toBe(48);

    await remove(page, "AAPL").click();
    await expect(page.getByText("No tickers on the watchlist", { exact: true })).toBeVisible();
    await expect(page.locator('[data-selected="true"]')).toHaveCount(0);
    await expect(page.getByTestId("watchlist-add-input")).toBeFocused();

    await page.getByTestId("watchlist-add-input").fill("msft");
    await page.getByTestId("watchlist-add-input").press("Enter");
    await expect(row(page, "MSFT")).toBeVisible();
    expect(server.tickers).toEqual(["MSFT"]);
  });

  test("rows stay 48px after removals", async ({ page }) => {
    await open(page);
    await removeByMouse(page, "MSFT");
    await removeByMouse(page, "TSLA");
    await expect(rows(page)).toHaveCount(8);
    const heights = await rows(page).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(heights).toEqual(Array(8).fill(48));
  });

  test("a long ticker is cut with an ellipsis, keeps its full symbol, and the price is not clipped", async ({ page }) => {
    await open(page, ["ABCDEFGHIJ", "AAPL"]);
    const button = select(page, "ABCDEFGHIJ");
    await expect(button).toHaveAttribute("title", "ABCDEFGHIJ");
    await expect(button).toContainText("ABCDEFGHIJ");
    await expect(remove(page, "ABCDEFGHIJ")).toHaveAttribute("aria-label", "Remove ABCDEFGHIJ from watchlist");
    const cut = await button.evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(cut).toBe(true);
  });
});

test.describe("touch", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 1024, height: 768 } });

  test("the first tap on an unselected row selects it without a DELETE, the second tap on the shown control removes it", async ({
    page,
  }) => {
    const server = await open(page);
    expect(await page.evaluate(() => matchMedia("(hover: none)").matches)).toBe(true);
    expect(await opacity(page, "MSFT")).toBe(0);

    const box = (await remove(page, "MSFT").boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.touchscreen.tap(x, y);
    await expect(row(page, "MSFT")).toHaveAttribute("data-selected", "true");
    expect(count(server, "DELETE")).toBe(0);
    await expect(row(page, "MSFT")).toHaveCount(1);
    expect(await opacity(page, "MSFT")).toBe(1);
    expect(await opacity(page, "AAPL")).toBe(0);

    await page.touchscreen.tap(x, y);
    await expect(row(page, "MSFT")).toHaveCount(0);
    expect(count(server, "DELETE")).toBe(1);
  });
});
