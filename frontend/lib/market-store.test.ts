import { describe, expect, it } from "vitest";
import { createStore, seedQuotes } from "./market-store";
import type { QuoteFrame, WatchlistItem } from "./types";

const base = {
  session_id: "s",
  session_baseline: null,
  session_change_percent: null,
  previous_price: null,
  change: null,
  change_percent: null,
  direction: null,
};

function item(ticker: string, price: number | null): WatchlistItem {
  return {
    ...base,
    ticker,
    added_at: "2026-11-16T15:00:00.000Z",
    price,
    quoted_at: price === null ? null : "2026-11-16T15:00:00.000Z",
    fetched_at: price === null ? null : "2026-11-16T15:00:00.000Z",
    status: price === null ? "unavailable" : "fresh",
  };
}

function streamed(ticker: string, price: number): QuoteFrame[string] {
  return { ...item(ticker, price), timestamp: 1 };
}

describe("seedQuotes", () => {
  it("adds a REST quote for a ticker the stream has not delivered", () => {
    const seeded = seedQuotes({}, [item("AAPL", 190.5)]);
    expect(seeded.AAPL.price).toBe(190.5);
  });

  it("adds a waiting entry for a listed ticker without a quote", () => {
    const seeded = seedQuotes({}, [item("AAPL", null)]);
    expect(seeded.AAPL.status).toBe("unavailable");
  });

  it("never overwrites a newer stream quote", () => {
    const current = { AAPL: streamed("AAPL", 200) };
    const seeded = seedQuotes(current, [item("AAPL", 190.5)]);
    expect(seeded.AAPL.price).toBe(200);
  });

  it("keeps stream quotes for tickers that are not listed", () => {
    const current = { TSLA: streamed("TSLA", 250) };
    const seeded = seedQuotes(current, [item("AAPL", 190.5)]);
    expect(Object.keys(seeded).sort()).toEqual(["AAPL", "TSLA"]);
  });
});

describe("createStore", () => {
  it("replaces the whole value and notifies subscribers", () => {
    const store = createStore<QuoteFrame>({ AAPL: streamed("AAPL", 1) });
    let calls = 0;
    store.subscribe(() => calls++);
    store.set({ MSFT: streamed("MSFT", 2) });
    expect(Object.keys(store.get())).toEqual(["MSFT"]);
    expect(calls).toBe(1);
  });

  it("stops notifying after unsubscribe", () => {
    const store = createStore(0);
    let calls = 0;
    const off = store.subscribe(() => calls++);
    off();
    store.set(1);
    expect(calls).toBe(0);
  });
});
