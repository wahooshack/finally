import type { FeedStatus } from "./types";

export type ConnectionState = "connecting" | "connected" | "reconnecting" | "disconnected";
export interface Connection {
  state: ConnectionState;
  firstErrorAt: number | null;
}

export const DISCONNECT_AFTER_MS = 15000;

export const START: Connection = { state: "connecting", firstErrorAt: null };

export function onOpen(): Connection {
  return { state: "disconnected", firstErrorAt: 0 };
}

export function onError(c: Connection, now: number, closed: boolean): Connection {
  return c;
}

export function onTick(c: Connection, now: number): Connection {
  return c;
}

export function backoffMs(attempt: number): number {
  return 0;
}

export function shownFeed(state: ConnectionState, feed: FeedStatus | null): FeedStatus | "unknown" {
  return "starting";
}
