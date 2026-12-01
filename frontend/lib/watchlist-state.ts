/** Placeholder so the RED commit compiles; replaced in the GREEN commit. */
export interface Message {
  text: string;
  tone: "error" | "info";
  from: "add" | "remove" | "sync";
}

export type Outcome =
  | { kind: "answer"; code: number; status: "added" | "unchanged" | "removed" | null; version: number | null }
  | { kind: "network" };

export interface ListState {
  tickers: string[] | null;
  loadFailed: boolean;
  version: number | null;
  stale: boolean;
  generation: number;
}

export type ListEvent =
  | { type: "response"; generation: number; version: number; tickers: string[] }
  | { type: "failure"; generation: number }
  | { type: "restart" };

export interface Pending {
  ticker: string;
  version: number;
  announce: string | null;
  reveal: "scroll" | "select" | null;
}

export function outcomeMessage(_action: "add" | "remove", _ticker: string, _outcome: Outcome): Message | null {
  return null;
}

export function messageLine(_message: Message | null, _stale: boolean): { text: string; tone: "error" | "info" } | null {
  return null;
}

export function reduceList(state: ListState, _event: ListEvent): ListState {
  return state;
}

export function settle(pending: Pending[], _applied: number): { done: Pending[]; rest: Pending[] } {
  return { done: [], rest: pending };
}
