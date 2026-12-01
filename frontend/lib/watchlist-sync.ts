import { createStore, quotesStore, seedQuotes } from "./market-store";
import { keepBuffer, pruneSeries } from "./series";
import { normalizeTicker, tickerError } from "./ticker";
import type { WatchlistResponse } from "./types";
import {
  outcomeMessage,
  reduceList,
  resolveSelection,
  settle,
  type ListState,
  type Message,
  type Outcome,
  type Pending,
} from "./watchlist-state";

const RETRY_MS = 3000;
const API = "/api/watchlist";

/** Tickers with an open position. Phase 2 has no holdings; Phase 3 replaces this with the real set. */
const HELD: ReadonlySet<string> = new Set();

export interface WatchlistState extends ListState {
  message: Message | null;
  announcement: string;
  selected: string | null;
  reveal: { ticker: string } | null;
}

const INITIAL: WatchlistState = {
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

/** Identifies the current mount; an answer that belongs to an older mount is dropped. */
let active: object | null = null;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let waiting: Pending[] = [];
/** Highest state_version any mutation answer has reported. */
let highestSeen = 0;

/** True while the ticker is watched or held: the one rule for frame filtering and buffer pruning. */
export function isDisplayed(ticker: string): boolean {
  return keepBuffer(ticker, new Set(watchlistStore.get().tickers ?? []), HELD);
}

function patch(change: Partial<WatchlistState>) {
  watchlistStore.set({ ...watchlistStore.get(), ...change });
}

function ensureRetry() {
  retryTimer ??= setTimeout(() => {
    retryTimer = undefined;
    void get();
  }, RETRY_MS);
}

/** Run the work that waited for a list at least as new as `version`. */
function settleWaiting(base: WatchlistState, version: number): WatchlistState {
  const { done, rest } = settle(waiting, version);
  waiting = rest;
  const next = { ...base };
  for (const entry of done) {
    if (entry.announce) next.announcement = entry.announce;
    if (entry.reveal === "select") next.selected = entry.ticker;
    if (entry.reveal) next.reveal = { ticker: entry.ticker };
  }
  return next;
}

/** One GET. Its result goes through reduceList, so a late or older answer never moves the screen back. */
async function get(): Promise<void> {
  const mount = active;
  const generation = watchlistStore.get().generation;
  let body: WatchlistResponse | null = null;
  try {
    const response = await fetch(API);
    if (response.ok) body = await response.json();
  } catch {
    body = null;
  }
  if (mount !== active) return;

  const before = watchlistStore.get();
  const next = body
    ? reduceList(before, {
        type: "response",
        generation,
        version: body.state_version,
        tickers: body.items.map((item) => item.ticker),
      })
    : reduceList(before, { type: "failure", generation });
  if (next === before) {
    if (generation === before.generation && (before.stale || before.loadFailed)) ensureRetry();
    return;
  }
  if (!body) {
    watchlistStore.set(next);
    ensureRetry();
    return;
  }
  clearTimeout(retryTimer);
  retryTimer = undefined;
  quotesStore.set(seedQuotes(quotesStore.get(), body.items));
  const settled = settleWaiting(next, body.state_version);
  const selected = resolveSelection(settled.selected, body.items.map((item) => item.ticker));
  watchlistStore.set({ ...settled, selected });
  pruneSeries(isDisplayed);
  if (body.state_version < highestSeen) void refetch();
}

/** First load; returns the cleanup that stops the retry timer and drops answers still in flight. */
export function startWatchlist(): () => void {
  const mount = {};
  active = mount;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  waiting = [];
  highestSeen = 0;
  watchlistStore.set(INITIAL);
  void get();
  return () => {
    if (active === mount) active = null;
    clearTimeout(retryTimer);
    retryTimer = undefined;
  };
}

/** Reload the list; folds into the running retry loop when there is one. */
export async function refetch(): Promise<void> {
  if (retryTimer !== undefined) return;
  await get();
}

/** The backend restarted: forget the old session's deferred work and load the list again (stub). */
export function restartWatchlist(): void {}

/** Drop the mutation message, for the next keystroke. */
export function clearMessage() {
  if (watchlistStore.get().message) patch({ message: null });
}

/** Make the ticker the one the chart shows. */
export function select(ticker: string) {
  patch({ selected: ticker });
}

async function attempt(url: string, init: RequestInit): Promise<Outcome> {
  const response = await fetch(url, init);
  if (response.status !== 200) return { kind: "answer", code: response.status, status: null, version: null };
  const body = await response.json();
  return { kind: "answer", code: 200, status: body.status, version: body.state_version ?? 0 };
}

/** One request ID per call; a rejected fetch or an unreadable 200 body is sent once more with the same ID. */
async function twice(request: (id: string) => Promise<Outcome>): Promise<Outcome> {
  const id = crypto.randomUUID();
  try {
    return await request(id);
  } catch {
    try {
      return await request(id);
    } catch {
      return { kind: "network" };
    }
  }
}

function send(ticker: string): Promise<Outcome> {
  return twice((id) =>
    attempt(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request_id: id, ticker }),
    }),
  );
}

/** Add a ticker. The announcement and the scroll wait until the list on screen shows the change. */
export async function addTicker(raw: string): Promise<"ok" | "invalid" | "failed"> {
  patch({ message: null, announcement: "" });
  const ticker = normalizeTicker(raw);
  const problem = tickerError(ticker);
  if (problem) {
    patch({ message: { text: problem, tone: "error", from: "add" } });
    return "invalid";
  }

  const outcome = await send(ticker);
  const message = outcomeMessage("add", ticker, outcome);
  if (message) patch({ message });

  if (outcome.kind === "network") {
    waiting.push({ ticker, version: 0, announce: null, reveal: null });
    void refetch();
    return "failed";
  }
  if (outcome.code !== 200 || (outcome.status !== "added" && outcome.status !== "unchanged")) return "failed";

  const version = outcome.version ?? 0;
  highestSeen = Math.max(highestSeen, version);
  waiting.push(
    outcome.status === "added"
      ? { ticker, version, announce: `${ticker} added to the watchlist.`, reveal: "scroll" }
      : { ticker, version, announce: null, reveal: "select" },
  );
  void refetch();
  return "ok";
}

/** Remove a ticker. The announcement waits until the list on screen no longer shows the row. */
export async function removeTicker(ticker: string): Promise<void> {
  patch({ message: null, announcement: "" });
  const outcome = await twice((id) =>
    attempt(`${API}/${encodeURIComponent(ticker)}?request_id=${id}`, { method: "DELETE" }),
  );
  const message = outcomeMessage("remove", ticker, outcome);
  if (message) patch({ message });

  if (outcome.kind === "network" || outcome.code === 404) {
    waiting.push({ ticker, version: 0, announce: null, reveal: null });
    void refetch();
    return;
  }
  if (outcome.code !== 200 || outcome.status !== "removed") return;

  const version = outcome.version ?? 0;
  highestSeen = Math.max(highestSeen, version);
  waiting.push({ ticker, version, announce: `${ticker} removed from the watchlist.`, reveal: null });
  void refetch();
}
