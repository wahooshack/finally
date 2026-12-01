/** Pure rules for watchlist messages, list versions and deferred announcements. */

export interface Message {
  text: string;
  tone: "error" | "info";
  from: "add" | "remove" | "sync";
}

export type Outcome =
  | { kind: "answer"; code: number; status: "added" | "unchanged" | "removed" | null; version: number | null }
  | { kind: "network" };

const STALE_WARNING = "Watchlist not refreshed. Retrying.";

function error(from: Message["from"], text: string): Message {
  return { text, tone: "error", from };
}

/** The mutation message for an answer, or null when nothing needs saying. */
export function outcomeMessage(action: "add" | "remove", ticker: string, outcome: Outcome): Message | null {
  const not = action === "add" ? `${ticker} not added` : `${ticker} not removed`;
  if (outcome.kind === "network") return error(action, `${not}. Check network.`);
  const { code, status } = outcome;
  if (action === "add" && code === 200 && status === "added") return null;
  if (action === "add" && code === 200 && status === "unchanged") {
    return { text: `${ticker} is already on the watchlist.`, tone: "info", from: action };
  }
  if (action === "remove" && code === 200 && status === "removed") return null;
  if (action === "remove" && code === 404) {
    return { text: `${ticker} was already removed.`, tone: "info", from: action };
  }
  if (code === 409 || (action === "remove" && code === 422)) return error(action, `${not}. Reload the page.`);
  if (action === "add" && code === 422) return error(action, `${not}. Check the ticker.`);
  if (code === 503) return error(action, `${not}: busy. Try again.`);
  return error(action, `${not} (${code}). Try again.`);
}

/** What the 24px line shows: the mutation message, else the stale warning, else nothing. */
export function messageLine(
  message: Message | null,
  stale: boolean,
): { text: string; tone: "error" | "info" } | null {
  if (message) return { text: message.text, tone: message.tone };
  return stale ? { text: STALE_WARNING, tone: "error" } : null;
}

export interface ListState {
  /** null until the first applied list */
  tickers: string[] | null;
  loadFailed: boolean;
  /** applied state_version; null before the first GET and after a restart */
  version: number | null;
  stale: boolean;
  generation: number;
}

export type ListEvent =
  | { type: "response"; generation: number; version: number; tickers: string[] }
  | { type: "failure"; generation: number }
  | { type: "restart" };

/** Apply a GET result or a restart; a discarded event returns the same object. */
export function reduceList<S extends ListState>(state: S, event: ListEvent): S {
  if (event.type === "restart") return { ...state, generation: state.generation + 1, version: null };
  if (event.generation !== state.generation) return state;
  if (event.type === "failure") {
    return state.tickers === null ? { ...state, loadFailed: true } : { ...state, stale: true };
  }
  if (state.version !== null && event.version < state.version) return state;
  return { ...state, tickers: event.tickers, version: event.version, stale: false, loadFailed: false };
}

/** Work that waits until a list with at least `version` is on screen. */
export interface Pending {
  ticker: string;
  version: number;
  announce: string | null;
  reveal: "scroll" | "select" | null;
}

/** Split the waiting work into what the applied version covers and what must keep waiting. */
export function settle(pending: Pending[], applied: number): { done: Pending[]; rest: Pending[] } {
  return {
    done: pending.filter((entry) => entry.version <= applied),
    rest: pending.filter((entry) => entry.version > applied),
  };
}
