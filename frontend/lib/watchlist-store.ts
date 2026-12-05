/** The watchlist store: its state shape, the store itself and the display rule. */
import { createStore, heldStore } from "./market-store";
import { keepBuffer } from "./series";
import type { ListState, Message } from "./watchlist-state";

export interface WatchlistState extends ListState {
  message: Message | null;
  announcement: string;
  selected: string | null;
  reveal: { ticker: string } | null;
}

export const INITIAL: WatchlistState = {
  tickers: null,
  loadFailed: false,
  version: null,
  stale: false,
  generation: 0,
  message: null,
  announcement: "",
  selected: null,
  reveal: null,
};

/** The listed tickers in API order, list freshness, the one mutation message and deferred UI work. */
export const watchlistStore = createStore<WatchlistState>(INITIAL);

/** True while the ticker is watched or held: the one rule for frame filtering and buffer pruning. */
export function isDisplayed(ticker: string): boolean {
  return keepBuffer(ticker, new Set(watchlistStore.get().tickers ?? []), new Set(heldStore.get()));
}

export function patch(change: Partial<WatchlistState>) {
  watchlistStore.set({ ...watchlistStore.get(), ...change });
}
