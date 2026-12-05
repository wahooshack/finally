import { createStore } from "./market-store";
import type { TradeRow, TradesResponse } from "./types";
import { shouldRefetch } from "./watchlist-state";

const API = "/api/portfolio/trades";

export interface TradesState {
  trades: TradeRow[] | null;
  version: number | null;
}

export const tradesStore = createStore<TradesState>({ trades: null, version: null });

let active: object | null = null;

/** One GET; an answer older than the applied version, or from an older mount, is dropped. */
async function get(): Promise<void> {
  const mount = active;
  if (mount === null) return;
  let body: TradesResponse | null = null;
  try {
    const response = await fetch(API);
    if (response.ok) body = await response.json();
  } catch {
    body = null;
  }
  if (mount !== active || body === null) return;
  const applied = tradesStore.get().version;
  if (applied !== null && body.state_version < applied) return;
  tradesStore.set({ trades: body.trades, version: body.state_version });
}

/** First load; returns the cleanup that drops answers still in flight. */
export function startTrades(): () => void {
  const mount = {};
  active = mount;
  void get();
  return () => {
    if (active === mount) active = null;
  };
}

export function refetchTrades(): Promise<void> {
  return get();
}

/** The backend restarted: forget the applied version so the next answer applies, then reload. */
export function restartTrades(): void {
  tradesStore.set({ ...tradesStore.get(), version: null });
  void get();
}

/** A feed_status carried this state_version: refetch when it is newer than the trades on screen. */
export function onTradesVersion(seen: number): void {
  if (shouldRefetch(tradesStore.get().version, seen)) void get();
}
