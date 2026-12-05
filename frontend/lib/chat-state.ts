import { formatPrice, formatQuantity } from "./format";
import type { ChatAction, ChatMessage } from "./types";

export const MAX_CHARS = 4000;
export const MAX_MESSAGES = 50;
export const STILL_RUNNING = "chat request still running";

export const STARTER_PROMPTS = [
  "How diversified is my portfolio?",
  "Buy 1 share of the top mover on my watchlist",
  "Add AMD to my watchlist",
] as const;

/** Input length in code points, as the backend counts it; empty means nothing but whitespace. */
export function counterState(text: string): { count: number; over: boolean; empty: boolean } {
  const count = [...text].length;
  return { count, over: count > MAX_CHARS, empty: text.trim() === "" };
}

function verb(a: ChatAction): string {
  if (a.type === "trade") return a.side === "sell" ? "Sell" : "Buy";
  return a.type === "watchlist_add" ? "Add" : "Remove";
}

function executed(a: ChatAction): string {
  if (a.type === "trade") {
    const done = a.side === "sell" ? "Sold" : "Bought";
    const price = formatPrice(a.result?.price as number);
    return `${done} ${formatQuantity(a.quantity ?? 0)} ${a.ticker} at $${price}`;
  }
  if (a.type === "watchlist_remove") return `Removed ${a.ticker} from the watchlist`;
  if (a.result?.status === "unchanged") return `${a.ticker} was already on the watchlist`;
  return `Added ${a.ticker} to the watchlist`;
}

/** One line per action: a status word, then what happened or why not. */
export function actionLine(a: ChatAction): string {
  if (a.status === "executed") return `Executed: ${executed(a)}`;
  if (a.status === "rejected") return `Rejected: ${a.error?.detail ?? ""}`;
  return `${a.status === "skipped" ? "Skipped" : "Pending"}: ${verb(a)} ${a.ticker}`;
}

export type SendOutcome = { kind: "response"; status: number; detail?: string } | { kind: "network" };

/** After one POST: done, wait and resend the same ID, or show an error. */
export function nextStep(outcome: SendOutcome): "done" | "wait" | "error" {
  if (outcome.kind === "network") return "error";
  if (outcome.status === 200) return "done";
  return outcome.status === 409 && outcome.detail === STILL_RUNNING ? "wait" : "error";
}

/** The last 50 messages. */
export function bound(messages: ChatMessage[]): ChatMessage[] {
  return messages.slice(-MAX_MESSAGES);
}

/** True while the newest assistant message is still being worked on. */
export function isRunning(messages: ChatMessage[]): boolean {
  const last = messages.findLast((m) => m.role === "assistant");
  return last?.status === "running";
}
