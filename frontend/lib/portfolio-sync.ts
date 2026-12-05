import { createStore, heldStore, quotesStore, seedPositionQuotes } from "./market-store";
import { applyTrade, heldTickers, reducePortfolio, type PortfolioState } from "./portfolio-state";
import { withOneRetry } from "./request";
import { pruneSeries } from "./series";
import { normalizeTicker } from "./ticker";
import {
  inputMessage,
  parseQuantity,
  pendingMessage,
  refetchAfter,
  tradeOutcomeMessage,
  type TradeMessage,
} from "./trade";
import type { PortfolioResponse, TradeResponse, TradeSide } from "./types";
import { refetchTrades } from "./trades-sync";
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
  publish(next);
}

/** Make an applied state visible: the held set follows its holdings and series nobody displays go. */
function publish(next: PortfolioState) {
  const held = heldTickers(next.positions);
  if (!sameList(held, heldStore.get())) heldStore.set(held);
  portfolioStore.set(next);
  pruneSeries(isDisplayed);
}

/** Apply a committed trade at once; the retry timer is left alone, a GET still reconciles. */
function applyTradeResponse(body: TradeResponse, generation: number) {
  const before = portfolioStore.get();
  const next = applyTrade(before, body, generation);
  if (next !== before) publish(next);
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
  clearTradeMessage();
  portfolioStore.set(reducePortfolio(portfolioStore.get(), { type: "restart" }));
  void get();
}

/** A feed_status carried this state_version: refetch when it is newer than the portfolio on screen. */
export function onPortfolioVersion(seen: number): void {
  if (shouldRefetch(portfolioStore.get().version, seen)) void refetchPortfolio();
}

export type TradeAnswer = { kind: "answer"; code: number; body: TradeResponse | { detail: string } | null };
export type TradeOutcome = TradeAnswer | { kind: "network" };

function reload() {
  void refetchPortfolio();
  void refetchWatchlist();
  void refetchTrades();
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
 * One plain attempt at a trade. A rejected fetch or an unreadable 200 body rejects the promise, so
 * withOneRetry resends it once with the same ID before any outcome is shown.
 */
export function placeTrade(
  ticker: string,
  side: TradeSide,
  quantity: number,
  requestId: string = crypto.randomUUID(),
): Promise<TradeAnswer> {
  return attempt(requestId, ticker, side, quantity);
}

export interface TradeState {
  pending: boolean;
  /** The control that started the pending trade (a Sell all row), or null for the bar */
  pressed: string | null;
  message: TradeMessage | null;
}

const IDLE: TradeState = { pending: false, pressed: null, message: null };

/** The trade bar state: whether a trade is in flight, which control sent it, and the one message. */
export const tradeStore = createStore<TradeState>(IDLE);

/** Drop the trade message, for the next keystroke. */
export function clearTradeMessage(): void {
  const state = tradeStore.get();
  if (state.message && !state.pending) tradeStore.set({ ...state, message: null });
}

/**
 * Send one trade with one request ID. A second call while one is pending does nothing. The portfolio
 * and the watchlist reload once, after the resend, when the trade may have committed.
 */
export async function executeTrade(
  ticker: string,
  side: TradeSide,
  quantity: number,
  pressed: string | null,
): Promise<"ok" | "failed"> {
  if (tradeStore.get().pending) return "failed";
  tradeStore.set({ pending: true, pressed, message: pendingMessage(side, ticker) });
  const generation = portfolioStore.get().generation;
  const outcome: TradeOutcome = await withOneRetry((id) => placeTrade(ticker, side, quantity, id));
  if (outcome.kind === "answer" && outcome.code === 200 && outcome.body && "trade" in outcome.body) {
    applyTradeResponse(outcome.body, generation);
  }
  tradeStore.set({ pending: false, pressed: null, message: tradeOutcomeMessage(side, ticker, outcome) });
  if (refetchAfter(outcome)) reload();
  return outcome.kind === "answer" && outcome.code === 200 ? "ok" : "failed";
}

/**
 * Close a position: sells the quantity of the last applied portfolio exactly as the API sent it, so the
 * server sees an exact full liquidation. The formatted text is never used.
 */
export async function sellAll(ticker: string): Promise<"ok" | "failed"> {
  const holding = portfolioStore.get().positions?.find((position) => position.ticker === ticker);
  if (!holding) return "failed";
  return executeTrade(ticker, "sell", holding.quantity, ticker);
}

/** Validate the typed text, then send. Invalid input shows its message and sends nothing. */
export async function submitTrade(
  rawTicker: string,
  side: TradeSide,
  quantityText: string,
): Promise<"ok" | "invalid" | "failed"> {
  if (tradeStore.get().pending) return "failed";
  const problem = inputMessage(rawTicker, quantityText);
  if (problem) {
    tradeStore.set({ ...IDLE, message: problem });
    return "invalid";
  }
  const parsed = parseQuantity(quantityText) as { value: number };
  tradeStore.set(IDLE);
  return executeTrade(normalizeTicker(rawTicker), side, parsed.value, null);
}
