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
export function outcomeMessage(
  action: "add" | "remove",
  ticker: string,
  outcome: Outcome,
  held = false,
): Message | null {
  const not = action === "add" ? `${ticker} not added` : `${ticker} not removed`;
  if (outcome.kind === "network") return error(action, `${not}. Check network.`);
  const { code, status } = outcome;
  if (action === "add" && code === 200 && status === "added") return null;
  if (action === "add" && code === 200 && status === "unchanged") {
    return { text: `${ticker} is already on the watchlist.`, tone: "info", from: action };
  }
  if (action === "remove" && code === 200 && status === "removed") {
    return held ? { text: `${ticker} removed. You still hold it.`, tone: "info", from: action } : null;
  }
  if (action === "remove" && code === 404) {
    return { text: `${ticker} was already removed.`, tone: "info", from: action };
  }
  if (code === 409 || (action === "remove" && code === 422)) return error(action, `${not}. Reload the page.`);
  if (action === "add" && code === 422) return error(action, `${not}. Check the ticker.`);
  if (code === 503) return error(action, `${not}: busy. Try again.`);
  return error(action, `${not} (${code}). Try again.`);
}

/** The screen-reader sentence for a removal that the list now shows. */
export function removedAnnouncement(ticker: string, held: boolean): string {
  return held
    ? `${ticker} removed from the watchlist. You still hold it.`
    : `${ticker} removed from the watchlist.`;
}

/** The screen-reader sentence when the chart ticker changed only because the old one is neither listed nor held. */
export function chartSwitchAnnouncement(ticker: string): string {
  return `Chart switched to ${ticker}.`;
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

/**
 * Keep the selection while it is listed or held, else the first listed ticker, else the first
 * holding (ticker order), else none. A held ticker never falls back while it is the selection.
 */
export function resolveSelection(selected: string | null, tickers: string[], held: readonly string[]): string | null {
  if (selected !== null && (tickers.includes(selected) || held.includes(selected))) return selected;
  return tickers[0] ?? held[0] ?? null;
}

/**
 * Where focus goes when the row that held it left the list: the next surviving row, else the
 * previous one, else the Add input (target null). Focus outside a removed row never moves.
 */
export function focusAfterRemoval(
  before: string[],
  after: string[],
  focused: string | null,
): { move: boolean; target: string | null } {
  if (focused === null || after.includes(focused)) return { move: false, target: null };
  const at = before.indexOf(focused);
  const survivors = (rows: string[]) => rows.filter((ticker) => after.includes(ticker));
  const next = survivors(before.slice(at + 1))[0];
  const previous = survivors(before.slice(0, Math.max(at, 0))).at(-1);
  return { move: true, target: next ?? previous ?? after[0] ?? null };
}

/** The Remove button is in the tab order for the selected row and the row that holds focus. */
export function removeTabIndex(ticker: string, selected: string | null, focused: string | null): 0 | -1 {
  return ticker === selected || ticker === focused ? 0 : -1;
}

/** True when a seen version is newer than the applied list; false while nothing is applied (that load is running). */
export function shouldRefetch(applied: number | null, seen: number): boolean {
  return applied !== null && seen > applied;
}

/**
 * What a change made in another tab shows here: the difference between the displayed and the new list,
 * minus tickers this tab is itself changing. Null when nothing else differs. Order alone is not a change.
 * A removed selected ticker that is still held keeps its chart, so it gets no "removed" message.
 */
export function otherTabChange(
  before: string[],
  after: string[],
  own: ReadonlySet<string>,
  selected: string | null,
  held: ReadonlySet<string>,
): { announce: string; message: Message | null } | null {
  const added = after.filter((ticker) => !before.includes(ticker) && !own.has(ticker));
  const removed = before.filter((ticker) => !after.includes(ticker) && !own.has(ticker));
  if (added.length === 0 && removed.length === 0) return null;
  if (selected !== null && removed.includes(selected) && !held.has(selected)) {
    return {
      announce: `${selected} was removed from the watchlist in another tab.`,
      message: { text: `${selected} was removed in another tab.`, tone: "info", from: "sync" },
    };
  }
  return { announce: "Watchlist updated in another tab.", message: null };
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
