/** Pure rules for applying portfolio answers: version and generation guards, and the held set. */
import type { Holding } from "./types";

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

/** Held tickers in the API (ticker) order; empty before the first load. */
export function heldTickers(positions: Holding[] | null): string[] {
  return positions === null ? [] : positions.map((position) => position.ticker);
}
