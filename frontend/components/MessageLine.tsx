"use client";

import { useStore } from "../lib/market-store";
import { liveRole } from "../lib/trade";
import { messageLine } from "../lib/watchlist-state";
import { watchlistStore } from "../lib/watchlist-sync";
import { StatusShape } from "./StatusShape";

/** The one 24px line under the Watchlist title bar; the wrapper stays mounted so changes are announced. */
export function MessageLine() {
  const message = useStore(watchlistStore, (s) => s.message);
  const stale = useStore(watchlistStore, (s) => s.stale);
  const line = messageLine(message, stale);
  return (
    <div
      role={liveRole(line?.tone ?? "info")}
      id="watchlist-message"
      data-testid="watchlist-message"
      data-tone={line?.tone}
      className={`flex shrink-0 items-center gap-1 overflow-hidden px-2 text-xs leading-6 ${
        line ? "h-6" : "h-0"
      } ${line?.tone === "error" ? "text-down" : "text-muted"}`}
    >
      {line && (
        <>
          <StatusShape shape={line.tone === "error" ? "cross" : "ring"} />
          <span className="truncate" title={line.text}>
            {line.text}
          </span>
        </>
      )}
    </div>
  );
}
