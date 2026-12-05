import type { FeedStatus } from "./types";

export type ConnectionState = "connecting" | "connected" | "reconnecting" | "disconnected";

/** firstErrorAt is when the current outage began; null after an open and before any error. */
export interface Connection {
  state: ConnectionState;
  firstErrorAt: number | null;
}

/** Without an open this long after the first error, the connection counts as disconnected. */
export const DISCONNECT_AFTER_MS = 15000;

const MAX_BACKOFF_MS = 10000;

export const START: Connection = { state: "connecting", firstErrorAt: null };

export function onOpen(): Connection {
  return { state: "connected", firstErrorAt: null };
}

/**
 * An error never restarts the 15 s limit: while the backend is down the browser keeps the
 * stream CONNECTING and fires an error about once a second, so only the first one counts.
 * A CLOSED stream means the browser gave up, which is disconnected at once.
 */
export function onError(c: Connection, now: number, closed: boolean): Connection {
  const firstErrorAt = c.firstErrorAt ?? now;
  if (closed || c.state === "disconnected") return { state: "disconnected", firstErrorAt };
  return { state: c.state === "connected" ? "reconnecting" : c.state, firstErrorAt };
}

/** Disconnected once 15 s have passed since the first error; the same object when nothing changes. */
export function onTick(c: Connection, now: number): Connection {
  if (c.firstErrorAt === null || c.state === "disconnected") return c;
  if (now - c.firstErrorAt < DISCONNECT_AFTER_MS) return c;
  return { state: "disconnected", firstErrorAt: c.firstErrorAt };
}

/** Delay before opening a new stream source: 1 s, doubling, capped at 10 s. */
export function backoffMs(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS);
}

/** Nothing is known about the provider unless the stream is open and a feed event has arrived. */
export function shownFeed(state: ConnectionState, feed: FeedStatus | null): FeedStatus | "unknown" {
  return state === "connected" && feed !== null ? feed : "unknown";
}
