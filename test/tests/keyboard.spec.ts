import { expect, test, type Locator, type Page } from "@playwright/test";

/** Keyboard-only demo path at the minimum layout, against the real backend (mock chat, simulator). */

test.use({ viewport: { width: 1024, height: 768 } });

/** Press Tab (or Shift+Tab) until the target has focus; every element focused on the way shows an outline. */
async function tabTo(page: Page, target: Locator, back = false) {
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(back ? "Shift+Tab" : "Tab");
    const focus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      // Watchlist and position row buttons draw their focus ring on the row (globals.css).
      const ringed = el.classList.contains("row-select") ? el.closest("li, tr") ?? el : el;
      return { label: el.outerHTML.slice(0, 120), outline: getComputedStyle(ringed).outlineStyle };
    });
    if (focus) expect(focus.outline, `visible focus on ${focus.label}`).not.toBe("none");
  }
  throw new Error("target never received focus");
}

async function cleanUp(page: Page) {
  const id = () => crypto.randomUUID();
  const portfolio = await (await page.request.get("/api/portfolio")).json();
  const aapl = portfolio.positions.find((p: { ticker: string }) => p.ticker === "AAPL");
  if (aapl) {
    await page.request.post("/api/portfolio/trade", {
      data: { request_id: id(), ticker: "AAPL", side: "sell", quantity: aapl.quantity },
    });
  }
  await page.request.delete(`/api/watchlist/AMD?request_id=${id()}`);
}

test.afterEach(async ({ page }) => cleanUp(page));

test("keyboard-only demo path", async ({ page }) => {
  // Starters show only in an empty conversation; earlier specs share this backend, so the first load sees none.
  let chatGets = 0;
  await page.route("**/api/chat", (route) =>
    route.request().method() === "GET" && chatGets++ === 0
      ? route.fulfill({ json: { chat_revision: 0, messages: [] } })
      : route.fallback(),
  );
  await page.goto("/");
  await expect(page.getByTestId("watchlist-row-AAPL")).toBeVisible();

  await tabTo(page, page.getByTestId("watchlist-add-input"));
  await page.keyboard.type("AMD");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("watchlist-row-AMD")).toBeVisible();

  await tabTo(page, page.getByTestId("trade-ticker"));
  await page.keyboard.type("AAPL");
  await tabTo(page, page.getByTestId("trade-quantity"));
  await page.keyboard.type("1");
  await tabTo(page, page.getByTestId("trade-buy"));
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("trade-message")).toContainText("Bought");

  await tabTo(page, page.getByRole("button", { name: "Open chat" }));
  await page.keyboard.press("Enter");
  const input = page.getByRole("textbox", { name: "Message" });
  await expect(input).toBeFocused();
  await tabTo(page, page.getByRole("button", { name: "Buy 1 share of the top mover on my watchlist" }), true);
  await page.keyboard.press("Enter");
  await expect(input).toBeFocused();
  await page.keyboard.press("Enter");
  const log = page.getByRole("log", { name: "Conversation" });
  await expect(log.getByText(/Executed: Bought 1 AAPL at \$/).last()).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(input).toBeHidden();
  await expect(page.getByRole("button", { name: "Open chat" })).toBeFocused();
});

test("the row remove control is drawn above the sparkline", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("watchlist-row-MSFT").hover();
  const remove = page.getByTestId("row-remove-MSFT");
  await expect(remove).toBeVisible();
  // The chart library sets z-index on its canvases; a button without a higher one is painted under the line.
  const stack = await remove.evaluate((button) => ({
    button: Number(getComputedStyle(button).zIndex) || 0,
    canvases: [...button.closest("li")!.querySelectorAll("canvas")].map((c) => Number(getComputedStyle(c).zIndex) || 0),
  }));
  expect(stack.canvases.length).toBeGreaterThan(0);
  expect(stack.button).toBeGreaterThan(Math.max(...stack.canvases));
});

test("info messages are status not alert", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("watchlist-row-AAPL")).toBeVisible();
  await page.getByTestId("watchlist-add-input").fill("AAPL");
  await page.getByTestId("watchlist-add-input").press("Enter");
  const message = page.getByTestId("watchlist-message");
  await expect(message).toHaveText("AAPL is already on the watchlist.");
  await expect(message).toHaveAttribute("role", "status");
});
