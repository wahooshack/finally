import { describe, expect, it } from "vitest";
import { filterFrame } from "./frame";
import type { QuoteFrame } from "./types";

function entry(ticker: string, session: string): QuoteFrame[string] {
  return {
    ticker,
    price: 1,
    timestamp: 1,
    quoted_at: null,
    fetched_at: null,
    status: "fresh",
    session_id: session,
    session_baseline: null,
    session_change_percent: null,
    previous_price: null,
    change: null,
    change_percent: null,
    direction: null,
  };
}

function frame(...entries: QuoteFrame[string][]): QuoteFrame {
  return Object.fromEntries(entries.map((e) => [e.ticker, e]));
}

const shown = (ticker: string) => ticker === "AAPL" || ticker === "MSFT";

describe("filterFrame", () => {
  it("drops tickers that are not displayed", () => {
    const result = filterFrame(frame(entry("AAPL", "s"), entry("TSLA", "s")), shown, "s");
    expect(Object.keys(result)).toEqual(["AAPL"]);
  });

  it("drops entries of another session when a session is applied", () => {
    const result = filterFrame(frame(entry("AAPL", "old"), entry("MSFT", "s")), shown, "s");
    expect(Object.keys(result)).toEqual(["MSFT"]);
  });

  it("keeps every displayed entry when no session is applied", () => {
    const result = filterFrame(frame(entry("AAPL", "a"), entry("MSFT", "b")), shown, null);
    expect(Object.keys(result).sort()).toEqual(["AAPL", "MSFT"]);
  });

  it("still drops undisplayed tickers when no session is applied", () => {
    const result = filterFrame(frame(entry("TSLA", "a")), shown, null);
    expect(result).toEqual({});
  });

  it("keeps an empty frame empty", () => {
    expect(filterFrame({}, shown, "s")).toEqual({});
  });

  it("keeps the entry objects unchanged", () => {
    const aapl = entry("AAPL", "s");
    expect(filterFrame(frame(aapl), shown, "s").AAPL).toBe(aapl);
  });
});
