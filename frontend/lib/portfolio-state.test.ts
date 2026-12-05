import { describe, expect, it } from "vitest";
import { seedPositionQuotes } from "./market-store";
import { applyTrade, heldTickers, reducePortfolio, type PortfolioState } from "./portfolio-state";
import type { Holding, Quote, QuoteFrame, TradeResponse } from "./types";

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

const NFLX: Holding = { ticker: "NFLX", quantity: 3, avg_cost: 600 };

function twoHeld(version = 1, generation = 0): PortfolioState {
  return reducePortfolio(
    { ...EMPTY, generation },
    { type: "response", generation, version, cash: 5000, positions: [AAPL, NFLX] },
  );
}

function tradeBody(ticker: string, side: "buy" | "sell", version: number, cash: number, position: Holding | null) {
  return {
    request_id: "b8d1166c-9163-45ae-ae3d-3676840f6950",
    status: "executed",
    state_version: version,
    trade: {
      id: "9c026acc-2632-48ec-b559-abde9b566e38",
      ticker,
      side,
      quantity: 1,
      price: 190.5,
      total: 190.5,
      executed_at: "2026-11-16T15:00:01.000Z",
      quoted_at: "2026-11-16T15:00:00.000Z",
      fetched_at: "2026-11-16T15:00:00.000Z",
    },
    cash_balance: cash,
    position,
    watchlist_added: false,
  } satisfies TradeResponse;
}

describe("applyTrade", () => {
  it("inserts a bought new ticker in ticker order", () => {
    const msft = { ticker: "MSFT", quantity: 2, avg_cost: 400 };
    const next = applyTrade(twoHeld(), tradeBody("MSFT", "buy", 2, 4200, msft), 0);
    expect(next.positions).toEqual([AAPL, msft, NFLX]);
    expect(next.cash).toBe(4200);
    expect(next.version).toBe(2);
  });

  it("replaces a held ticker on a buy and keeps the other holdings as the same objects", () => {
    const state = twoHeld();
    const bigger = { ticker: "AAPL", quantity: 3, avg_cost: 191 };
    const next = applyTrade(state, tradeBody("AAPL", "buy", 2, 4000, bigger), 0);
    expect(next.positions?.[0]).toEqual(bigger);
    expect(next.positions?.[1]).toBe(state.positions?.[1]);
  });

  it("replaces the quantity on a partial sell and keeps avg_cost as sent", () => {
    const rest = { ticker: "NFLX", quantity: 2, avg_cost: 600 };
    const next = applyTrade(twoHeld(), tradeBody("NFLX", "sell", 2, 5600, rest), 0);
    expect(next.positions).toEqual([AAPL, rest]);
  });

  it("removes the ticker on a full sell", () => {
    const next = applyTrade(twoHeld(), tradeBody("AAPL", "sell", 2, 5190.5, null), 0);
    expect(next.positions).toEqual([NFLX]);
  });

  it("gives an empty list when the only holding is closed", () => {
    const next = applyTrade(loaded(), tradeBody("AAPL", "sell", 2, 10000, null), 0);
    expect(next.positions).toEqual([]);
  });

  it("stores numbers exactly as sent", () => {
    const odd = { ticker: "AAPL", quantity: 0.30000000000000004, avg_cost: 190.5 };
    const next = applyTrade(loaded(), tradeBody("AAPL", "buy", 2, 9000, odd), 0);
    expect(next.positions?.[0].quantity).toBe(0.30000000000000004);
  });

  it("clears stale", () => {
    const state = { ...loaded(), stale: true };
    const next = applyTrade(state, tradeBody("AAPL", "buy", 2, 9000, AAPL), 0);
    expect(next.stale).toBe(false);
  });

  it("discards a lower version and returns the same object", () => {
    const state = loaded(5);
    expect(applyTrade(state, tradeBody("AAPL", "buy", 4, 9000, AAPL), 0)).toBe(state);
  });

  it("skips an equal version and returns the same object", () => {
    const state = loaded(5);
    expect(applyTrade(state, tradeBody("AAPL", "buy", 5, 9000, AAPL), 0)).toBe(state);
  });

  it("applies a response exactly one version ahead", () => {
    const next = applyTrade(loaded(3), tradeBody("AAPL", "buy", 4, 9000, AAPL), 0);
    expect(next.version).toBe(4);
    expect(next.cash).toBe(9000);
  });

  it("skips a response more than one version ahead, leaving the refetch to reconcile", () => {
    const state = loaded(3);
    expect(applyTrade(state, tradeBody("MSFT", "buy", 5, 9000, AAPL), 0)).toBe(state);
  });

  it("discards a response from another generation and returns the same object", () => {
    const state = loaded(1, 2);
    expect(applyTrade(state, tradeBody("AAPL", "buy", 9, 9000, AAPL), 1)).toBe(state);
  });

  it("applies nothing before the first load", () => {
    expect(applyTrade(EMPTY, tradeBody("AAPL", "buy", 1, 9809.5, AAPL), 0)).toBe(EMPTY);
  });
});
