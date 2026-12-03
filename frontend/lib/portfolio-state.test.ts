import { describe, expect, it } from "vitest";
import { seedPositionQuotes } from "./market-store";
import { heldTickers, reducePortfolio, type PortfolioState } from "./portfolio-state";
import type { Holding, Quote, QuoteFrame } from "./types";

const EMPTY: PortfolioState = {
  cash: null,
  positions: null,
  version: null,
  stale: false,
  loadFailed: false,
  generation: 0,
};

const AAPL: Holding = { ticker: "AAPL", quantity: 1, avg_cost: 190.5 };

function loaded(version = 1, generation = 0): PortfolioState {
  return reducePortfolio(
    { ...EMPTY, generation },
    { type: "response", generation, version, cash: 9809.5, positions: [AAPL] },
  );
}

describe("reducePortfolio response", () => {
  it("applies cash, positions and version and clears the flags", () => {
    const state = reducePortfolio(
      { ...EMPTY, stale: true, loadFailed: true },
      { type: "response", generation: 0, version: 3, cash: 9809.5, positions: [AAPL] },
    );
    expect(state).toEqual({
      cash: 9809.5,
      positions: [AAPL],
      version: 3,
      stale: false,
      loadFailed: false,
      generation: 0,
    });
  });

  it("discards a lower version and returns the same object", () => {
    const state = loaded(5);
    const next = reducePortfolio(state, { type: "response", generation: 0, version: 4, cash: 1, positions: [] });
    expect(next).toBe(state);
  });

  it("applies an equal version", () => {
    const next = reducePortfolio(loaded(5), { type: "response", generation: 0, version: 5, cash: 1, positions: [] });
    expect(next.cash).toBe(1);
  });

  it("applies a higher version", () => {
    const next = reducePortfolio(loaded(5), { type: "response", generation: 0, version: 6, cash: 2, positions: [] });
    expect(next.cash).toBe(2);
    expect(next.version).toBe(6);
  });

  it("discards an answer from another generation", () => {
    const state = loaded(5, 2);
    const next = reducePortfolio(state, { type: "response", generation: 1, version: 9, cash: 1, positions: [] });
    expect(next).toBe(state);
  });

  it("stores the numbers exactly as the API sent them", () => {
    const odd: Holding = { ticker: "AAPL", quantity: 0.30000000000000004, avg_cost: 190.5 };
    const next = reducePortfolio(EMPTY, {
      type: "response",
      generation: 0,
      version: 1,
      cash: 9809.5,
      positions: [odd],
    });
    expect(next.cash).toBe(9809.5);
    expect(next.positions?.[0].quantity).toBe(0.30000000000000004);
  });
});

describe("Sell all quantity", () => {
  it("survives JSON exactly, so the posted number is the stored double", () => {
    const sent = JSON.parse(JSON.stringify({ quantity: 0.1 + 0.2 })).quantity;
    expect(sent).toBe(0.30000000000000004);
    expect(sent).not.toBe(0.3);
  });
});

describe("reducePortfolio failure", () => {
  it("sets loadFailed before the first load", () => {
    const next = reducePortfolio(EMPTY, { type: "failure", generation: 0 });
    expect(next.loadFailed).toBe(true);
    expect(next.stale).toBe(false);
  });

  it("sets stale after a load and keeps cash and positions", () => {
    const next = reducePortfolio(loaded(), { type: "failure", generation: 0 });
    expect(next.stale).toBe(true);
    expect(next.loadFailed).toBe(false);
    expect(next.cash).toBe(9809.5);
    expect(next.positions).toEqual([AAPL]);
  });

  it("discards a failure from another generation", () => {
    const state = loaded(1, 3);
    expect(reducePortfolio(state, { type: "failure", generation: 2 })).toBe(state);
  });
});

describe("reducePortfolio restart", () => {
  it("raises the generation and clears only the version", () => {
    const next = reducePortfolio(loaded(4, 1), { type: "restart" });
    expect(next).toEqual({ ...loaded(4, 1), generation: 2, version: null });
  });

  it("lets a low version of the new generation apply", () => {
    const restarted = reducePortfolio(loaded(9, 0), { type: "restart" });
    const next = reducePortfolio(restarted, { type: "response", generation: 1, version: 0, cash: 10000, positions: [] });
    expect(next.version).toBe(0);
    expect(next.cash).toBe(10000);
  });
});

describe("heldTickers", () => {
  it("keeps the API order", () => {
    const positions: Holding[] = [
      { ticker: "MSFT", quantity: 1, avg_cost: 1 },
      { ticker: "AAPL", quantity: 1, avg_cost: 1 },
    ];
    expect(heldTickers(positions)).toEqual(["MSFT", "AAPL"]);
  });

  it("gives an empty list before the first load", () => {
    expect(heldTickers(null)).toEqual([]);
  });
});

const quote: Quote = {
  price: 190.5,
  quoted_at: "2026-11-16T15:00:00.000Z",
  fetched_at: "2026-11-16T15:00:00.000Z",
  status: "fresh",
  session_id: "s",
  session_baseline: 190.5,
  session_change_percent: 0,
  previous_price: 190.5,
  change: 0,
  change_percent: 0,
  direction: "flat",
};

describe("seedPositionQuotes", () => {
  it("adds a position quote with a null timestamp for a ticker missing from the frame", () => {
    const seeded = seedPositionQuotes({}, [{ ticker: "AAPL", quote }]);
    expect(seeded.AAPL).toEqual({ ...quote, ticker: "AAPL", timestamp: null });
  });

  it("never overwrites a streamed quote", () => {
    const current: QuoteFrame = { AAPL: { ...quote, price: 200, ticker: "AAPL", timestamp: 1 } };
    const seeded = seedPositionQuotes(current, [{ ticker: "AAPL", quote }]);
    expect(seeded.AAPL.price).toBe(200);
  });

  it("keeps quotes for tickers that are not positions", () => {
    const current: QuoteFrame = { TSLA: { ...quote, ticker: "TSLA", timestamp: 1 } };
    const seeded = seedPositionQuotes(current, [{ ticker: "AAPL", quote }]);
    expect(Object.keys(seeded).sort()).toEqual(["AAPL", "TSLA"]);
  });
});
