import { createStore } from "./market-store";
import type { HistoryPoint, HistoryResponse } from "./types";

const API = "/api/portfolio/history";
const POLL_MS = 30_000;

/** Snapshots from the last 24 hours; null before the first load. */
export const historyStore = createStore<HistoryPoint[] | null>(null);

let active: object | null = null;

async function get(): Promise<void> {
  const mount = active;
  if (mount === null) return;
  let body: HistoryResponse | null = null;
  try {
    const response = await fetch(API);
    if (response.ok) body = await response.json();
  } catch {
    body = null;
  }
  if (mount === active && body !== null) historyStore.set(body.points);
}

/** First load, then one GET every 30 s to match the snapshot cadence; returns the cleanup. */
export function startHistory(): () => void {
  const mount = {};
  active = mount;
  void get();
  const timer = setInterval(() => void get(), POLL_MS);
  return () => {
    if (active === mount) active = null;
    clearInterval(timer);
  };
}

export function refetchHistory(): Promise<void> {
  return get();
}
