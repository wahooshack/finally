import { useCallback, useSyncExternalStore } from "react";
import { START, type Connection } from "./connection";
import type { FeedEvent, MarketMode, Quote, QuoteFrame, WatchlistItem } from "./types";

export interface Store<T> {
  get: () => T;
  set: (value: T) => void;
  subscribe: (listener: () => void) => () => void;
}

/** A tiny external store, so 2 Hz quote frames never pass through React state. */
export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Read primitives derived from several stores; re-render only when the selected value changes. */
export function useStores<S>(stores: Pick<Store<unknown>, "subscribe">[], select: () => S): S {
  const subscribe = useCallback(
    (listener: () => void) => {
      const offs = stores.map((store) => store.subscribe(listener));
      return () => offs.forEach((off) => off());
    },
    stores,
  );
  return useSyncExternalStore(subscribe, select, select);
}

/** Read one store through a selector that returns a primitive. */
export function useStore<T, S>(store: Store<T>, selector: (value: T) => S): S {
  return useStores([store], () => selector(store.get()));
}

/** The latest stream frame; each frame replaces the whole value. */
export const quotesStore = createStore<QuoteFrame>({});

/** Browser to backend connection state, written only by the stream client. */
export const connectionStore = createStore<Connection>(START);

/** The latest feed_status event, or null before the first one on this page. */
export const feedStore = createStore<FeedEvent | null>(null);

/** The backend session_id applied from feed_status; unlike feedStore it survives a reconnect. */
export const sessionStore = createStore<string | null>(null);

/** The restart strip: the new session and its market mode while shown, null when hidden or dismissed. */
export const restartStore = createStore<{ sessionId: string; mode: MarketMode } | null>(null);

/** Shared one-second clock in epoch milliseconds, so aging rows turn Stale without messages. */
export const clockStore = createStore(Date.now());

/** Start the shared clock; returns the function that stops it. */
export function startClock(): () => void {
  clockStore.set(Date.now());
  const id = setInterval(() => clockStore.set(Date.now()), 1000);
  return () => clearInterval(id);
}

/** The held tickers in API order, so the watchlist and portfolio syncs share one set without importing each other. */
export const heldStore = createStore<readonly string[]>([]);

/** Add REST quotes only for tickers the stream has not delivered, so a late answer never overwrites a newer quote. */
export function seedQuotes(current: QuoteFrame, items: WatchlistItem[]): QuoteFrame {
  const seeded = { ...current };
  for (const item of items) {
    seeded[item.ticker] ??= { ...item, timestamp: null };
  }
  return seeded;
}

/** Add a position's quote only for a ticker missing from the frame, never over a streamed quote. */
export function seedPositionQuotes(current: QuoteFrame, positions: { ticker: string; quote: Quote }[]): QuoteFrame {
  const seeded = { ...current };
  for (const { ticker, quote } of positions) {
    seeded[ticker] ??= { ...quote, ticker, timestamp: null };
  }
  return seeded;
}
