"use client";

import { connectionStore, useStore } from "../lib/market-store";

const MESSAGE = {
  reconnecting: "Reconnecting. Showing last received prices.",
  disconnected: "Disconnected from the backend. Showing last received prices. Retrying.",
} as const;
const BORDER = { reconnecting: "border-accent", disconnected: "border-down" } as const;

/** Fixed 48px notice under the Watchlist title while the stream is down; nothing otherwise. */
export function Banner() {
  const state = useStore(connectionStore, (c) => c.state);
  if (state !== "reconnecting" && state !== "disconnected") return null;
  return (
    <div
      data-testid="watchlist-banner"
      className={`box-border h-12 shrink-0 overflow-hidden border-l-2 px-2 py-1 text-xs leading-5 shadow-[inset_0_-1px_0_var(--color-line-subtle)] ${BORDER[state]}`}
    >
      {MESSAGE[state]}
    </div>
  );
}
