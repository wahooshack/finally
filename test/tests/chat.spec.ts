import { expect, test, type Page } from "@playwright/test";

/** Chat against the real backend with LLM_MOCK=true and the simulator. The starter test runs first, on an empty conversation. */

const input = (page: Page) => page.getByRole("textbox", { name: "Message" });
const log = (page: Page) => page.getByRole("log", { name: "Conversation" });

function countChatPosts(page: Page): () => number {
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/chat") posts += 1;
  });
  return () => posts;
}

test.use({ viewport: { width: 1440, height: 900 } });

test("starter prompt fills the input without sending", async ({ page }) => {
  const posts = countChatPosts(page);
  await page.goto("/");
  await page.getByRole("button", { name: "How diversified is my portfolio?" }).click();
  await expect(input(page)).toHaveValue("How diversified is my portfolio?");
  await expect(input(page)).toBeFocused();
  await page.waitForTimeout(300);
  expect(posts()).toBe(0);
});

test("buy via chat executes, updates positions and persists across reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("positions-profit")).toBeVisible();
  await input(page).fill("buy");
  await input(page).press("Enter");
  await expect(log(page).getByText(/Executed: Bought 1 AAPL at \$/).last()).toBeVisible();
  await expect(page.locator("#panel-positions-title").locator("..").locator("..").locator('tr[data-ticker="AAPL"]')).toBeVisible();
  await expect(input(page)).toHaveValue("");
  await page.reload();
  await expect(log(page).getByText(/Executed: Bought 1 AAPL at \$/).last()).toBeVisible();

  // Sell it back: later specs share this backend and read the real portfolio.
  await input(page).fill("sell");
  await input(page).press("Enter");
  await expect(log(page).getByText(/Executed: Sold 1 AAPL at \$/).last()).toBeVisible();
  await expect(page.getByTestId("positions-empty")).toBeVisible();
});

test("the counter shows the length and blocks an over-long message", async ({ page }) => {
  await page.goto("/");
  await input(page).fill("x".repeat(4001));
  await expect(page.getByTestId("chat-counter")).toHaveText("4001 / 4000");
  await expect(page.getByRole("button", { name: "Send message" })).toBeDisabled();
  await expect(page.getByText("Message is over 4000 characters")).toBeVisible();
});

test("double Enter sends one request", async ({ page }) => {
  const posts = countChatPosts(page);
  await page.goto("/");
  await expect(log(page)).toBeVisible();
  await input(page).fill("hello");
  await input(page).press("Enter");
  await input(page).press("Enter");
  await expect(log(page).getByText("Mock response.").last()).toBeVisible();
  expect(posts()).toBe(1);
});

test("Shift+Enter adds a newline instead of sending", async ({ page }) => {
  const posts = countChatPosts(page);
  await page.goto("/");
  await input(page).fill("line one");
  await input(page).press("Shift+Enter");
  await expect(input(page)).toHaveValue("line one\n");
  expect(posts()).toBe(0);
});

test.describe("compact layout", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("the rail opens and closes the chat, and Escape returns focus", async ({ page }) => {
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Open chat" });
    await expect(input(page)).toBeHidden();
    await toggle.click();
    await expect(input(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Close chat" })).toHaveAttribute("aria-expanded", "true");
    await input(page).press("Escape");
    await expect(input(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Open chat" })).toBeFocused();
  });
});
