/** Pure rules for applying portfolio answers: version and generation guards, and the held set. */
import type { Holding, TradeResponse } from "./types";

export interface PortfolioState {
  /** null until the first applied portfolio */
  cash: number | null;
  positions: Holding[] | null;
  /** applied state_version; null before the first GET and after a restart */
  version: number | null;
  stale: boolean;
  loadFailed: boolean;
  generation: number;
}

export type PortfolioEvent =
  | { type: "response"; generation: number; version: number; cash: number; positions: Holding[] }
  | { type: "failure"; generation: number }
  | { type: "restart" };

/** Apply a GET result or a restart; a discarded event returns the same object. */
export function reducePortfolio(state: PortfolioState, event: PortfolioEvent): PortfolioState {
  if (event.type === "restart") return { ...state, generation: state.generation + 1, version: null };
  if (event.generation !== state.generation) return state;
  if (event.type === "failure") {
    return state.positions === null ? { ...state, loadFailed: true } : { ...state, stale: true };
  }
  if (state.version !== null && event.version < state.version) return state;
  return {
    ...state,
    cash: event.cash,
    positions: event.positions,
    version: event.version,
    stale: false,
    loadFailed: false,
  };
}

function withTraded(positions: Holding[], body: TradeResponse): Holding[] {
  const others = positions.filter((holding) => holding.ticker !== body.trade.ticker);
  if (body.position === null) return others;
  const { ticker, quantity, avg_cost } = body.position;
  return [...others, { ticker, quantity, avg_cost }].sort((a, b) => (a.ticker < b.ticker ? -1 : 1));
}

/**
 * Apply a committed trade response: the traded position is merged into the held list and the result goes
 * through reducePortfolio, so another generation is discarded. It is applied only when it is the next
 * version: another tab's change in between leaves the refetch to reconcile, since the response carries
 * one position only. Before the first load nothing is applied for the same reason.
 */
export function applyTrade(state: PortfolioState, body: TradeResponse, generation: number): PortfolioState {
  if (state.positions === null || state.version === null || body.state_version !== state.version + 1) return state;
  return reducePortfolio(state, {
    type: "response",
    generation,
    version: body.state_version,
    cash: body.cash_balance,
    positions: withTraded(state.positions, body),
  });
}

/** Held tickers in the API (ticker) order; empty before the first load. */
export function heldTickers(positions: Holding[] | null): string[] {
  return positions === null ? [] : positions.map((position) => position.ticker);
}
