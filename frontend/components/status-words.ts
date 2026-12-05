import type { ConnectionState } from "../lib/connection";
import type { QuoteStatus } from "../lib/types";
import type { Shape } from "./StatusShape";

/** The one place the quote status words, shapes and colours are defined. */
export const QUOTE_WORD: Record<QuoteStatus, string> = {
  fresh: "Fresh",
  stale: "Stale",
  unavailable: "Unavailable",
};

export const QUOTE_SHAPE: Record<QuoteStatus, Shape> = { fresh: "circle", stale: "half", unavailable: "ring" };

export const QUOTE_SHAPE_COLOR: Record<QuoteStatus, string> = {
  fresh: "text-up",
  stale: "text-accent",
  unavailable: "text-muted",
};

export const QUOTE_WORD_COLOR: Record<QuoteStatus, string> = {
  fresh: "text-muted",
  stale: "text-accent",
  unavailable: "text-muted",
};

/** The one place the connection words, shapes and colours are defined. */
export const CONNECTION: Record<ConnectionState, { shape: Shape; color: string; word: string }> = {
  connecting: { shape: "half", color: "text-accent", word: "Connecting" },
  connected: { shape: "circle", color: "text-up", word: "Connected" },
  reconnecting: { shape: "half", color: "text-accent", word: "Reconnecting" },
  disconnected: { shape: "cross", color: "text-down", word: "Disconnected" },
};
