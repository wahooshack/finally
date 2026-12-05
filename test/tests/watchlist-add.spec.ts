import { expect, test, type Page } from "@playwright/test";
import { emit, TEN } from "./fake-stream";
import { count, gate, installFakeServer, type Reply } from "./fake-server";

const FORMAT = "Tickers are 1 to 10 letters or dots.";
const STALE = "Watchlist not refreshed. Retrying.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const THIRTY = Array.from({ length: 30 }, (_, i) => String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)));
const LAST = THIRTY[29];

const input = (page: Page) => page.getByTestId("watchlist-add-input");
const button = (page: Page) => page.getByTestId("watchlist-add-button");
const form = (page: Page) => page.getByTestId("watchlist-add-form");
const message = (page: Page) => page.getByTestId("watchlist-message");
const announce = (page: Page) => page.getByTestId("watchlist-announce");
const list = (page: Page) => page.getByTestId("watchlist-list");
const row = (page: Page, ticker: string) => page.getByTestId(`watchlist-row-${ticker}`);
const rows = (page: Page) => page.locator('[data-testid^="watchlist-row-"]');

async function open(page: Page, tickers: string[] = TEN) {
  const server = await installFakeServer(page, tickers);
  await page.goto("/");
  if (tickers.length > 0) await expect(rows(page)).toHaveCount(tickers.length);
  return server;
}

/** The same, on a fake clock that stands still until a test runs it. */
async function openPaused(page: Page, tickers: string[] = TEN) {
  await page.clock.install({ time: new Date("2026-11-16T14:59:51.000Z") }); // nine seconds early: a slow load cannot pass the pause
  const server = await open(page, tickers);
  await page.clock.pauseAt(new Date("2026-11-16T15:00:01.000Z"));
  return server;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function submit(page: Page, text: string) {
  await input(page).fill(text);
  await input(page).press("Enter");
}

const outline = (locator: ReturnType<typeof input>) =>
  locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return `${style.outlineStyle} ${style.outlineWidth} offset ${style.outlineOffset}`;
  });

test("the empty input shows its placeholder, and submitting it sends nothing", async ({ page }) => {
  const server = await open(page);
  await expect(input(page)).toHaveAttribute("placeholder", "Add ticker");
  await expect(input(page)).toHaveAttribute("aria-label", "Ticker to add");

  await input(page).press("Enter");
  await expect(message(page)).toHaveText("Enter a ticker.");
  await expect(message(page)).toHaveAttribute("data-tone", "error");
  await expect(message(page)).toHaveAttribute("role", "alert");
  await expect(input(page)).toBeFocused();
  expect(count(server, "POST")).toBe(0);
});

test("a value that fails the format rule is not sent, stays selected, and a keystroke clears the message", async ({
  page,
}) => {
  const server = await open(page);
  await input(page).fill("a1");
  await expect(input(page)).toHaveValue("A1");
  await input(page).press("Enter");

  await expect(message(page)).toHaveText(FORMAT);
  await expect(input(page)).toHaveValue("A1");
  await expect(input(page)).toBeFocused();
  await expect(input(page)).toHaveAttribute("aria-invalid", "true");
  await expect(input(page)).toHaveAttribute("aria-describedby", "watchlist-message");
  const selected = await input(page).evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]);
  expect(selected).toEqual([0, 2]);
  expect(count(server, "POST")).toBe(0);

  await input(page).press("Backspace");
  await expect(message(page)).toHaveText("");
  await expect(input(page)).toHaveAttribute("aria-invalid", "false");
});

test("a long paste stays visible in the input and fails validation instead of being cut", async ({ page }) => {
  const server = await open(page);
  const long = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  await submit(page, long.toLowerCase());
  await expect(input(page)).toHaveValue(long);
  await expect(message(page)).toHaveText(FORMAT);
  expect(count(server, "POST")).toBe(0);
  const fits = await message(page).locator("span").evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(fits).toBe(true);
});

test("while an add is pending the button reads Adding, the form is busy and a second submit does nothing", async ({
  page,
}) => {
  const server = await open(page);
  const held = gate();
  server.script.POST.push({ hold: held.promise });
  await input(page).fill("pypl");
  const idle = await button(page).boundingBox();

  await input(page).press("Enter");
  await expect(button(page)).toHaveText("Adding");
  await expect(button(page)).toHaveAttribute("aria-disabled", "true");
  await expect(form(page)).toHaveAttribute("aria-busy", "true");
  await expect(input(page)).toHaveJSProperty("readOnly", true);
  expect(await button(page).boundingBox()).toEqual(idle);

  await input(page).press("Enter");
  await button(page).click({ force: true });
  await pause(150);
  expect(count(server, "POST")).toBe(1);

  held.open();
  await expect(button(page)).toHaveText("Add");
  await expect(form(page)).toHaveAttribute("aria-busy", "false");
  await expect(input(page)).toHaveValue("");
  await expect(input(page)).toBeFocused();
  expect(await button(page).boundingBox()).toEqual(idle);
});

const FAILURES: { name: string; reply: Reply; text: string }[] = [
  { name: "422", reply: { status: 422, json: { detail: "bad" } }, text: "MSFT not added. Check the ticker." },
  { name: "409", reply: { status: 409, json: { detail: "bad" } }, text: "MSFT not added. Reload the page." },
  { name: "503", reply: { status: 503, json: { detail: "bad" } }, text: "MSFT not added: busy. Try again." },
  { name: "500", reply: { status: 500, json: { detail: "bad" } }, text: "MSFT not added (500). Try again." },
];

for (const failure of FAILURES) {
  test(`an add answered ${failure.name} shows its message, keeps the text and focuses the input`, async ({
    page,
  }) => {
    const server = await open(page);
    server.script.POST.push(failure.reply);
    await submit(page, "msft");

    await expect(message(page)).toHaveText(failure.text);
    await expect(message(page)).toHaveAttribute("data-tone", "error");
    await expect(input(page)).toHaveValue("MSFT");
    await expect(input(page)).toBeFocused();
    await expect(input(page)).toHaveAttribute("aria-invalid", "true");
    await expect(button(page)).toHaveText("Add");
    await expect(form(page)).toHaveAttribute("aria-busy", "false");
    await pause(150);
    expect(count(server, "POST")).toBe(1);
    expect(count(server, "GET")).toBe(1);
  });
}

test("a network failure is sent once more with the same ID, then shows the message and reconciles", async ({
  page,
}) => {
  const server = await open(page);
  server.script.POST.push({ abort: true }, { abort: true });
  await submit(page, "msft");

  await expect(message(page)).toHaveText("MSFT not added. Check network.");
  await expect(input(page)).toHaveValue("MSFT");
  await expect(input(page)).toBeFocused();
  await expect.poll(() => count(server, "GET")).toBe(2);
  const posts = server.calls.filter((call) => call.method === "POST");
  expect(posts.length).toBe(2);
  expect(posts[0].request_id).toBe(posts[1].request_id);
  expect(posts[0].request_id).toMatch(UUID);
});

test("one network failure followed by an answer adds the ticker without a message", async ({ page }) => {
  const server = await open(page);
  server.script.POST.push({ abort: true });
  await submit(page, "pypl");

  await expect(row(page, "PYPL")).toBeVisible();
  await expect(message(page)).toHaveText("");
  await expect(input(page)).toHaveValue("");
  const posts = server.calls.filter((call) => call.method === "POST");
  expect(posts.length).toBe(2);
  expect(posts[1].request_id).toBe(posts[0].request_id);
});

test("every user action gets its own request ID, a UUID", async ({ page }) => {
  const server = await open(page);
  await submit(page, "pypl");
  await expect(row(page, "PYPL")).toBeVisible();
  await submit(page, "qqq");
  await expect(row(page, "QQQ")).toBeVisible();
  const ids = server.calls.filter((call) => call.method === "POST").map((call) => call.request_id);
  expect(ids.length).toBe(2);
  expect(ids[0]).toMatch(UUID);
  expect(ids[1]).toMatch(UUID);
  expect(ids[0]).not.toBe(ids[1]);
});

test("the announcement and the scroll wait until the list shows the added row", async ({ page }) => {
  const server = await open(page, THIRTY);
  const held = gate();
  server.script.GET.push({ hold: held.promise });
  await submit(page, "pypl");

  await expect(input(page)).toHaveValue("");
  await expect(input(page)).toBeFocused();
  await expect.poll(() => count(server, "GET")).toBe(2);
  await expect(announce(page)).toHaveText("");
  await expect(row(page, "PYPL")).toHaveCount(0);

  held.open();
  await expect(row(page, "PYPL")).toBeInViewport();
  await expect(announce(page)).toHaveText("PYPL added to the watchlist.");
  await expect(announce(page)).toHaveAttribute("role", "status");
  await expect(list(page)).toHaveAttribute("data-state-version", String(server.version));
});

test("an unchanged add shows the info message and scrolls to the existing row", async ({ page }) => {
  const server = await open(page, THIRTY);
  await expect(row(page, LAST)).not.toBeInViewport();
  await submit(page, LAST.toLowerCase());

  await expect(message(page)).toHaveText(`${LAST} is already on the watchlist.`);
  await expect(message(page)).toHaveAttribute("data-tone", "info");
  await expect(row(page, LAST)).toBeInViewport();
  await expect(input(page)).toHaveValue("");
  await expect(input(page)).toBeFocused();
  await expect(rows(page)).toHaveCount(30);
  await expect(announce(page)).toHaveText("");
  expect(server.version).toBe(1);
});

test("a failed refetch keeps the list, shows the stale warning, hides it behind a message and retries until applied", async ({
  page,
}) => {
  const server = await openPaused(page);
  server.script.GET.push({ status: 500, json: {} }, { status: 500, json: {} });
  await submit(page, "pypl");

  await expect(message(page)).toHaveText(STALE);
  await expect(message(page)).toHaveAttribute("data-tone", "error");
  await expect(list(page)).toHaveAttribute("data-stale", "true");
  await expect(list(page)).toHaveAttribute("data-state-version", "1");
  await expect(rows(page)).toHaveCount(10);
  await expect(announce(page)).toHaveText("");

  await submit(page, "a1");
  await expect(message(page)).toHaveText(FORMAT);
  await page.clock.runFor(3000);
  await expect.poll(() => count(server, "GET")).toBe(3);
  await expect(list(page)).toHaveAttribute("data-stale", "true");
  await expect(message(page)).toHaveText(FORMAT);

  await input(page).press("Backspace");
  await expect(message(page)).toHaveText(STALE);

  await page.clock.runFor(3000);
  await expect(row(page, "PYPL")).toBeVisible();
  await expect(list(page)).toHaveAttribute("data-stale", "false");
  await expect(list(page)).toHaveAttribute("data-state-version", "2");
  await expect(message(page)).toHaveText("");
  await expect(announce(page)).toHaveText("PYPL added to the watchlist.");
});

test("a slow older list that arrives last is ignored", async ({ page }) => {
  const server = await open(page);
  const held = gate();
  server.script.GET.push({ hold: held.promise });
  await submit(page, "aaa");
  await expect(input(page)).toHaveValue("");
  await expect.poll(() => count(server, "GET")).toBe(2);

  await submit(page, "bbb");
  await expect(row(page, "BBB")).toBeVisible();
  await expect(list(page)).toHaveAttribute("data-state-version", "3");

  held.open();
  await pause(300);
  await expect(list(page)).toHaveAttribute("data-state-version", "3");
  await expect(row(page, "BBB")).toBeVisible();
  await expect(rows(page)).toHaveCount(12);
});

test("an empty list shows its line and the form stays usable", async ({ page }) => {
  await open(page, []);
  await expect(page.getByText("No tickers on the watchlist", { exact: true })).toBeVisible();
  await submit(page, "aapl");
  await expect(row(page, "AAPL")).toBeVisible();
  await expect(page.getByText("No tickers on the watchlist", { exact: true })).toHaveCount(0);
});

test("at 1024 x 768 the banner, a message and all ten rows fit and the title bar parts do not overlap", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page);
  await emit(page, "open");
  await emit(page, "error");
  await expect(page.getByTestId("watchlist-banner")).toBeVisible();
  await submit(page, "a1");
  await expect(message(page)).toHaveText(FORMAT);

  const body = (await list(page).boundingBox())!;
  const boxes = await rows(page).evaluateAll((els) =>
    els.map((el) => {
      const b = el.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom };
    }),
  );
  expect(boxes.length).toBe(10);
  for (const box of boxes) {
    expect(box.top).toBeGreaterThanOrEqual(body.y - 0.5);
    expect(box.bottom).toBeLessThanOrEqual(body.y + body.height + 0.5);
  }
  expect(await list(page).evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);

  const title = (await page.getByRole("heading", { name: "Watchlist" }).boundingBox())!;
  const field = (await input(page).boundingBox())!;
  const add = (await button(page).boundingBox())!;
  const panel = (await page.getByRole("region", { name: "Watchlist", exact: true }).boundingBox())!;
  expect(title.x + title.width).toBeLessThanOrEqual(field.x);
  expect(field.x + field.width).toBeLessThanOrEqual(add.x);
  expect(add.x + add.width).toBeLessThanOrEqual(panel.x + panel.width);
});

test("the input then the button take focus in tab order, each with an inset 2px ring", async ({ page }) => {
  await open(page);
  await input(page).focus();
  expect(await outline(input(page))).toBe("solid 2px offset -2px");
  await page.keyboard.press("Tab");
  await expect(button(page)).toBeFocused();
  expect(await outline(button(page))).toBe("solid 2px offset -2px");
});

test("a foreign origin cannot add a ticker on the live backend", async ({ request }) => {
  const before = await (await request.get("/api/watchlist")).json();
  const response = await request.post("/api/watchlist", {
    headers: { Origin: "http://evil.test" },
    data: { request_id: crypto.randomUUID(), ticker: "ZZZZ" },
  });
  expect(response.status()).toBe(403);

  const after = await (await request.get("/api/watchlist")).json();
  expect(after.items.length).toBe(before.items.length);
  expect(after.state_version).toBe(before.state_version);
});
