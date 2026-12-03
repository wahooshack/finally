import { createStore, heldStore, quotesStore, seedQuotes } from "./market-store";
import { withOneRetry } from "./request";
import { keepBuffer, pruneSeries } from "./series";
import { normalizeTicker, tickerError } from "./ticker";
import type { WatchlistResponse } from "./types";
import {
  chartSwitchAnnouncement,
  otherTabChange,
  outcomeMessage,
  reduceList,
  removedAnnouncement,
  resolveSelection,
  settle,
  shouldRefetch,
  type ListState,
  type Message,
  type Outcome,
  type Pending,
} from "./watchlist-state";

const RETRY_MS = 3000;
const API = "/api/watchlist";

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
/** Highest state_version a mutation answer or a feed_status has reported. */
let highestSeen = 0;
/** Tickers with a mutation request in flight, with how many; they count as this tab's own change. One map per mount. */
let inFlight = new Map<string, number>();

function hold(ticker: string): () => void {
  const mine = inFlight;
  mine.set(ticker, (mine.get(ticker) ?? 0) + 1);
  return () => {
    const left = (mine.get(ticker) ?? 1) - 1;
    if (left > 0) mine.set(ticker, left);
    else mine.delete(ticker);
  };
}

/** True while the ticker is watched or held: the one rule for frame filtering and buffer pruning. */
export function isDisplayed(ticker: string): boolean {
  return keepBuffer(ticker, new Set(watchlistStore.get().tickers ?? []), new Set(heldStore.get()));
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
  if (mount === null) return;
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
  const tickers = body.items.map((item) => item.ticker);
  const own = new Set([...waiting.map((entry) => entry.ticker), ...inFlight.keys()]);
  const held = heldStore.get();
  const change =
    before.tickers && before.version !== null
      ? otherTabChange(before.tickers, tickers, own, before.selected, new Set(held))
      : null;
  const settled = settleWaiting(next, body.state_version);
  if (change) {
    if (settled.announcement === next.announcement) settled.announcement = change.announce;
    if (change.message) settled.message = change.message;
  }
  const selected = resolveSelection(settled.selected, tickers, held);
  watchlistStore.set({ ...settled, selected });
  pruneSeries(isDisplayed);
  // Ask again only while the list moves forward: a server that never reaches highestSeen must not be polled in a loop.
  const advanced = before.version === null || body.state_version > before.version;
  if (advanced && body.state_version < highestSeen) void refetch();
}

/**
 * Re-resolve the selection after a holding change: selling the last share of an unlisted selected
 * ticker moves the chart at once, announced because no visible message says so.
 */
function reconcileSelection() {
  const { tickers, selected } = watchlistStore.get();
  if (tickers === null) return;
  const next = resolveSelection(selected, tickers, heldStore.get());
  if (next === null || next === selected) return;
  patch(selected === null ? { selected: next } : { selected: next, announcement: chartSwitchAnnouncement(next) });
  pruneSeries(isDisplayed);
}

/**
 * First load; returns the cleanup that stops the retry timer and drops answers still in flight.
 * The generation keeps rising across mounts, so a mutation sent by an older mount is never tracked.
 */
export function startWatchlist(): () => void {
  const mount = {};
  active = mount;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  waiting = [];
  highestSeen = 0;
  inFlight = new Map();
  watchlistStore.set({ ...INITIAL, generation: watchlistStore.get().generation + 1 });
  const unsubscribeHeld = heldStore.subscribe(reconcileSelection);
  void get();
  return () => {
    unsubscribeHeld();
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

/**
 * The backend restarted. Rows, selection and stale stay; the message, the deferred work and the
 * applied version go, the generation rises so no answer issued before is applied, and one GET starts.
 * The highest version seen is reset too: a new session may count lower (a replaced database), and
 * the tail of get() would otherwise refetch without end.
 */
export function restartWatchlist(): void {
  clearTimeout(retryTimer);
  retryTimer = undefined;
  waiting = [];
  highestSeen = 0;
  const before = watchlistStore.get();
  watchlistStore.set({
    ...reduceList(before, { type: "restart" }),
    message: null,
    announcement: "",
    reveal: null,
  });
  void get();
}

/** A feed_status carried this state_version: remember it and refetch when it is newer than the list. */
export function onStateVersion(seen: number): void {
  highestSeen = Math.max(highestSeen, seen);
  if (shouldRefetch(watchlistStore.get().version, seen)) void refetch();
}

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

function send(ticker: string): Promise<Outcome> {
  return withOneRetry((id) =>
    attempt(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request_id: id, ticker }),
    }),
  );
}

/**
 * Queue deferred work for a mutation answer. An answer of a mutation sent before a restart belongs to
 * the old session: its version and work are dropped, so only the refetch that follows remains.
 */
function track(sentIn: number, entry: Pending): void {
  if (watchlistStore.get().generation !== sentIn) return;
  highestSeen = Math.max(highestSeen, entry.version);
  waiting.push(entry);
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

  const sentIn = watchlistStore.get().generation;
  const release = hold(ticker);
  const outcome = await send(ticker);
  const result = afterAdd(ticker, sentIn, outcome);
  release();
  return result;
}

/** The synchronous part after an add answer, so the ticker stays own until its pending entry exists. */
function afterAdd(ticker: string, sentIn: number, outcome: Outcome): "ok" | "failed" {
  const message = outcomeMessage("add", ticker, outcome);
  if (message) patch({ message });

  if (outcome.kind === "network") {
    track(sentIn, { ticker, version: 0, announce: null, reveal: null });
    void refetch();
    return "failed";
  }
  if (outcome.code !== 200 || (outcome.status !== "added" && outcome.status !== "unchanged")) return "failed";

  const version = outcome.version ?? 0;
  track(
    sentIn,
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
  const sentIn = watchlistStore.get().generation;
  const release = hold(ticker);
  const outcome = await withOneRetry((id) =>
    attempt(`${API}/${encodeURIComponent(ticker)}?request_id=${id}`, { method: "DELETE" }),
  );
  afterRemove(ticker, sentIn, outcome);
  release();
}

/** The synchronous part after a remove answer, so the ticker stays own until its pending entry exists. */
function afterRemove(ticker: string, sentIn: number, outcome: Outcome): void {
  const held = heldStore.get().includes(ticker);
  const message = outcomeMessage("remove", ticker, outcome, held);
  if (message) patch({ message });

  if (outcome.kind === "network" || outcome.code === 404) {
    track(sentIn, { ticker, version: 0, announce: null, reveal: null });
    void refetch();
    return;
  }
  if (outcome.code !== 200 || outcome.status !== "removed") return;

  const version = outcome.version ?? 0;
  track(sentIn, { ticker, version, announce: removedAnnouncement(ticker, held), reveal: null });
  void refetch();
}
