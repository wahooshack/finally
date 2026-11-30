import type { Page } from "@playwright/test";
import type { WatchlistItem } from "../../frontend/lib/types";

/** Default tickers in PLAN order. */
export const TEN = ["AAPL", "GOOGL", "MSFT", "AMZN", "TSLA", "NVDA", "META", "JPM", "V", "NFLX"];

const SESSION = "00000000-0000-4000-8000-000000000000";

/** A watchlist item with no quote yet; overrides set any field. */
export function quote(ticker: string, overrides: Partial<WatchlistItem> = {}): WatchlistItem {
  return {
    ticker,
    added_at: "2026-11-16T15:00:00.000Z",
    price: null,
    quoted_at: null,
    fetched_at: null,
    status: "unavailable",
    session_id: SESSION,
    session_baseline: null,
    session_change_percent: null,
    previous_price: null,
    change: null,
    change_percent: null,
    direction: null,
    ...overrides,
  };
}

/**
 * Replace window.EventSource with an EventTarget-based fake and serve /api/watchlist.
 * The live instance is exposed as window.__fakeEventSource; no request reaches the feed.
 */
export async function installFakeStream(page: Page, items: WatchlistItem[]) {
  await page.addInitScript(() => {
    class FakeEventSource extends EventTarget {
      readyState = 0;
      url: string;
      constructor(url: string) {
        super();
        this.url = url;
        (window as any).__fakeEventSource = this;
      }
      dispatchEvent(event: Event) {
        (this as any)["on" + event.type]?.(event);
        return super.dispatchEvent(event);
      }
      close() {
        this.readyState = 2;
      }
    }
    (window as any).EventSource = FakeEventSource;
  });
  await page.route("**/api/watchlist", (route) =>
    route.fulfill({
      json: { state_version: 0, feed_status: "healthy", items },
    }),
  );
}

/** Dispatch an event on the fake stream: open, error, message or feed_status. */
export async function emit(page: Page, type: string, data?: unknown) {
  await page.evaluate(
    ([t, d]) => {
      const source = (window as any).__fakeEventSource as EventTarget;
      const event =
        t === "open" || t === "error"
          ? new Event(t)
          : new MessageEvent(t, { data: JSON.stringify(d) });
      source.dispatchEvent(event);
    },
    [type, data] as const,
  );
}
