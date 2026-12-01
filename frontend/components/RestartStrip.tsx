"use client";

import { restartStore, useStore } from "../lib/market-store";
import { restartText } from "../lib/restart";
import { watchlistStore } from "../lib/watchlist-sync";

/** Hide the strip, then focus the selected row's select button, or the Add input without a selection. */
function dismiss() {
  restartStore.set(null);
  const selected = watchlistStore.get().selected;
  const target =
    selected === null
      ? '[data-testid="watchlist-add-input"]'
      : `[data-testid="row-select-${selected}"]`;
  document.querySelector<HTMLElement>(target)?.focus();
}

/**
 * The 48px restart notice at the top of the Chart panel body. The status wrapper is always mounted
 * (zero height when empty) and the strip is keyed by session, so a second restart replaces it and is announced.
 */
export function RestartStrip() {
  const restart = useStore(restartStore, (value) => value);
  return (
    <div role="status" data-testid="restart-region" className="shrink-0">
      {restart && (
        <div
          key={restart.sessionId}
          data-testid="restart-notice"
          className="box-border flex h-12 items-center gap-2 border-l-2 border-accent bg-panel px-2 py-1 text-xs leading-5 shadow-[inset_0_-1px_0_var(--color-line-subtle)]"
        >
          <span className="min-w-0 flex-1">{restartText(restart.mode)}</span>
          <button
            type="button"
            data-testid="restart-dismiss"
            onClick={dismiss}
            className="h-6 w-18 shrink-0 cursor-pointer rounded-sm border border-line bg-raised text-xs font-semibold leading-5 text-text hover:bg-line"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
