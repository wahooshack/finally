import { createStore, heldStore, quotesStore, seedPositionQuotes } from "./market-store";
import { heldTickers, reducePortfolio, type PortfolioState } from "./portfolio-state";
import { pruneSeries } from "./series";
import type { PortfolioResponse, TradeResponse, TradeSide } from "./types";
import { shouldRefetch } from "./watchlist-state";
import { isDisplayed, refetch as refetchWatchlist } from "./watchlist-sync";

const RETRY_MS = 3000;
const API = "/api/portfolio";

const INITIAL: PortfolioState = {
  cash: null,
  positions: null,
  version: null,
  stale: false,
  loadFailed: false,
  generation: 0,
};

/** Cash, holdings and their freshness; the quotes they are valued against live in quotesStore. */
export const portfolioStore = createStore<PortfolioState>(INITIAL);

/** Identifies the current mount; an answer that belongs to an older mount is dropped. */
let active: object | null = null;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

function ensureRetry() {
  retryTimer ??= setTimeout(() => {
    retryTimer = undefined;
    void get();
  }, RETRY_MS);
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((ticker, i) => ticker === b[i]);
}

/** One GET. Its result goes through reducePortfolio, so a late, older or pre-restart answer never wins. */
async function get(): Promise<void> {
  const mount = active;
  if (mount === null) return;
  const generation = portfolioStore.get().generation;
  let body: PortfolioResponse | null = null;
  try {
    const response = await fetch(API);
    if (response.ok) body = await response.json();
  } catch {
    body = null;
  }
  if (mount !== active) return;

  const before = portfolioStore.get();
  const next = body
    ? reducePortfolio(before, {
        type: "response",
        generation,
        version: body.state_version,
        cash: body.cash_balance,
        positions: body.positions.map(({ ticker, quantity, avg_cost }) => ({ ticker, quantity, avg_cost })),
      })
    : reducePortfolio(before, { type: "failure", generation });
  if (next === before) {
    if (generation === before.generation && (before.stale || before.loadFailed)) ensureRetry();
    return;
  }
  if (!body) {
    portfolioStore.set(next);
    ensureRetry();
    return;
  }
  clearTimeout(retryTimer);
  retryTimer = undefined;
  quotesStore.set(seedPositionQuotes(quotesStore.get(), body.positions));
  const held = heldTickers(next.positions);
  if (!sameList(held, heldStore.get())) heldStore.set(held);
  portfolioStore.set(next);
  pruneSeries(isDisplayed);
}

/** First load; returns the cleanup that stops the retry timer and drops answers still in flight. */
export function startPortfolio(): () => void {
  const mount = {};
  active = mount;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  heldStore.set([]);
  portfolioStore.set({ ...INITIAL, generation: portfolioStore.get().generation + 1 });
  void get();
  return () => {
    if (active === mount) active = null;
    clearTimeout(retryTimer);
    retryTimer = undefined;
  };
}

/** Reload the portfolio; folds into the running retry loop when there is one. */
export async function refetchPortfolio(): Promise<void> {
  if (retryTimer !== undefined) return;
  await get();
}

/**
 * The backend restarted. Cash, positions and the held set stay on screen, the applied version goes and
 * the generation rises so no answer issued before is applied; one GET starts.
 */
export function restartPortfolio(): void {
  clearTimeout(retryTimer);
  retryTimer = undefined;
  portfolioStore.set(reducePortfolio(portfolioStore.get(), { type: "restart" }));
  void get();
}

/** A feed_status carried this state_version: refetch when it is newer than the portfolio on screen. */
export function onPortfolioVersion(seen: number): void {
  if (shouldRefetch(portfolioStore.get().version, seen)) void refetchPortfolio();
}

export type TradeAnswer = { kind: "answer"; code: number; body: TradeResponse | { detail: string } | null };
export type TradeOutcome = TradeAnswer | { kind: "network" };

/** A 4xx or a 503 changed nothing; a 200 or any other 5xx may have committed. */
function changedNothing(code: number): boolean {
  return (code >= 400 && code < 500) || code === 503;
}

function reload() {
  void refetchPortfolio();
  void refetchWatchlist();
}

async function attempt(requestId: string, ticker: string, side: TradeSide, quantity: number): Promise<TradeAnswer> {
  const response = await fetch("/api/portfolio/trade", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ request_id: requestId, ticker, side, quantity }),
  });
  if (response.status === 200) return { kind: "answer", code: 200, body: await response.json() };
  if (response.status === 400) {
    return { kind: "answer", code: 400, body: await response.json().catch(() => null) };
  }
  return { kind: "answer", code: response.status, body: null };
}

/**
 * One attempt at a trade. A rejected fetch or an unreadable 200 body rejects the promise, so the
 * same-ID resend added later sees every network failure before an outcome is shown. The portfolio and
 * the watchlist reload after every answer that may have committed and after a network failure.
 */
export async function placeTrade(
  ticker: string,
  side: TradeSide,
  quantity: number,
  requestId: string = crypto.randomUUID(),
): Promise<TradeAnswer> {
  let answer: TradeAnswer;
  try {
    answer = await attempt(requestId, ticker, side, quantity);
  } catch (error) {
    reload();
    throw error;
  }
  if (!changedNothing(answer.code)) reload();
  return answer;
}
