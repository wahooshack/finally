import { createStore, quotesStore, seedQuotes, tickersStore } from "./market-store";
import type { WatchlistResponse } from "./types";

const RETRY_MS = 3000;

export interface Message {
  text: string;
  tone: "error" | "info";
}

export interface WatchlistState {
  tickers: string[] | null;
  loadFailed: boolean;
  message: Message | null;
}

/** The listed tickers in API order, the load state and the one mutation message. */
export const watchlistStore = createStore<WatchlistState>({
  tickers: null,
  loadFailed: false,
  message: null,
});

function patch(change: Partial<WatchlistState>) {
  watchlistStore.set({ ...watchlistStore.get(), ...change });
}

/** GET the list, then publish it to the watchlist, ticker and quote stores. Throws when the fetch fails. */
async function fetchList(): Promise<void> {
  const response = await fetch("/api/watchlist");
  if (!response.ok) throw new Error(`status ${response.status}`);
  const body: WatchlistResponse = await response.json();
  quotesStore.set(seedQuotes(quotesStore.get(), body.items));
  const listed = body.items.map((item) => item.ticker);
  tickersStore.set(listed);
  patch({ tickers: listed, loadFailed: false });
}

/** First load with a 3 s retry; returns the cleanup that stops it. */
export function startWatchlist(): () => void {
  let cancelled = false;
  let retry: ReturnType<typeof setTimeout> | undefined;

  async function load() {
    try {
      await fetchList();
    } catch {
      if (cancelled) return;
      patch({ loadFailed: true });
      retry = setTimeout(load, RETRY_MS);
    }
  }

  load();
  return () => {
    cancelled = true;
    clearTimeout(retry);
  };
}

/** Reload the list after a change; a failure keeps the list on screen. */
export async function refetch(): Promise<void> {
  try {
    await fetchList();
  } catch {
    // the next change or the periodic load tries again
  }
}

function post(body: string): Promise<Response> {
  const init = { method: "POST", headers: { "Content-Type": "application/json" }, body };
  return fetch("/api/watchlist", init).catch(() => fetch("/api/watchlist", init));
}

/** Add a ticker with one request ID; a rejected fetch is retried once with that same ID. True after a 200. */
export async function addTicker(ticker: string): Promise<boolean> {
  patch({ message: null });
  let response: Response;
  try {
    response = await post(JSON.stringify({ request_id: crypto.randomUUID(), ticker }));
  } catch {
    patch({ message: { text: `${ticker} not added. Check network.`, tone: "error" } });
    return false;
  }
  if (!response.ok) {
    patch({ message: { text: `${ticker} not added (${response.status}). Try again.`, tone: "error" } });
    return false;
  }
  await refetch();
  return true;
}
