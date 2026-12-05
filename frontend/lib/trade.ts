/** Pure rules of the trade bar: quantity parsing, availability, outcome texts and the message region. */
import { formatPrice, formatQuantity } from "./format";
import type { TradeOutcome } from "./portfolio-sync";
import { normalizeTicker, tickerError } from "./ticker";
import type { QuoteStatus, TradeResponse, TradeSide } from "./types";

export type Tone = "success" | "pending" | "error" | "info";

export interface TradeMessage {
  text: string;
  tone: Tone;
  field: "ticker" | "quantity" | null;
}

const PLAIN_DECIMAL = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
const MAX_QUANTITY = 1e12;
const NOT_A_NUMBER = "Quantity must be a number above 0.";

/** A plain decimal above 0 and at most 1e12; `Number()` alone would accept `1e5` and `0x10`. */
export function parseQuantity(text: string): { value: number } | { error: string } {
  const trimmed = text.trim();
  if (trimmed === "") return { error: "Enter a quantity." };
  if (!PLAIN_DECIMAL.test(trimmed)) return { error: NOT_A_NUMBER };
  const value = Number(trimmed);
  if (!(value > 0)) return { error: NOT_A_NUMBER };
  if (value > MAX_QUANTITY) return { error: "Quantity is at most 1,000,000,000,000." };
  return { value };
}

function error(text: string, field: TradeMessage["field"] = null): TradeMessage {
  return { text, tone: "error", field };
}

/** The validation message for the typed text, or null when a trade may be sent. */
export function inputMessage(ticker: string, quantityText: string): TradeMessage | null {
  const problem = tickerError(normalizeTicker(ticker));
  if (problem) return error(problem, "ticker");
  const parsed = parseQuantity(quantityText);
  return "error" in parsed ? error(parsed.error, "quantity") : null;
}

/**
 * Why Buy and Sell are paused for the typed ticker, or null. An untracked ticker is never paused, so
 * the server's not-tracked reason stays reachable. The text is stable (no age) so a live region
 * does not re-announce it as the clock ticks.
 */
export function tradeGate(
  ticker: string,
  watched: ReadonlySet<string>,
  held: ReadonlySet<string>,
  status: QuoteStatus,
): string | null {
  const t = normalizeTicker(ticker);
  if (tickerError(t) || (!watched.has(t) && !held.has(t))) return null;
  if (status === "unavailable") return `No ${t} quote yet. Trading paused.`;
  if (status === "stale") return `${t} quote is stale. Trading paused.`;
  return null;
}

export function pendingMessage(side: TradeSide, ticker: string): TradeMessage {
  return { text: `${side === "buy" ? "Buying" : "Selling"} ${ticker}`, tone: "pending", field: null };
}

function filledText(body: TradeResponse): string {
  const { trade, position, watchlist_added } = body;
  const verb = trade.side === "buy" ? "Bought" : "Sold";
  const base = `${verb} ${formatQuantity(trade.quantity)} ${trade.ticker} at ${formatPrice(trade.price)}.`;
  if (trade.side === "buy") return watchlist_added ? `${base} Added to watchlist.` : base;
  return position === null ? `${base} Position closed.` : base;
}

const UNKNOWN = "Trade status unknown. Check Positions before retrying.";

/** The one message for a trade answer; a 400 detail is the backend's own text. */
export function tradeOutcomeMessage(_side: TradeSide, _ticker: string, outcome: TradeOutcome): TradeMessage {
  if (outcome.kind === "network") return error(UNKNOWN);
  const { code, body } = outcome;
  if (code === 200 && body && "trade" in body) return { text: filledText(body), tone: "success", field: null };
  if (code === 400 && body && "detail" in body) return error(body.detail);
  if (code === 422) return error("Trade not sent. Check the ticker and quantity.");
  if (code === 409) return error("Trade not placed. Reload the page.");
  if (code === 503) return error("Trade not placed: busy. Try again.");
  return error(`Trade failed (${code}). Try again.`);
}

/** Errors interrupt; every other tone is announced politely. */
export function liveRole(tone: Tone): "alert" | "status" {
  return tone === "error" ? "alert" : "status";
}

/**
 * What the one message region shows: the message, else the not-refreshed warning, else the paused
 * reason. The note is the ticking age, rendered outside the live text.
 */
export function tradeRegion(
  message: TradeMessage | null,
  portfolioStale: boolean,
  paused: string | null,
  age: string | null,
): { text: string; tone: Tone; note: string | null } | null {
  if (message) return { text: message.text, tone: message.tone, note: null };
  if (portfolioStale) return { text: "Positions not refreshed. Retrying.", tone: "error", note: null };
  return paused ? { text: paused, tone: "info", note: age === null ? null : `Quote age ${age}.` } : null;
}

/** A 4xx or a 503 changed nothing; a 200, any other 5xx and a network failure may have committed. */
export function refetchAfter(outcome: TradeOutcome): boolean {
  if (outcome.kind === "network") return true;
  const { code } = outcome;
  return !((code >= 400 && code < 500) || code === 503);
}
