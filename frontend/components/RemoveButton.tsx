"use client";

import { StatusShape } from "./StatusShape";

interface RemoveButtonProps {
  ticker: string;
  pending: boolean;
  tabIndex: 0 | -1;
  onRemove: () => void;
}

/**
 * The row's remove control: a fixed 24px button over the right end of the sparkline slot.
 * aria-disabled instead of disabled while pending, so a focused button keeps focus.
 */
export function RemoveButton({ ticker, pending, tabIndex, onRemove }: RemoveButtonProps) {
  return (
    <button
      type="button"
      data-testid={`row-remove-${ticker}`}
      aria-label={`Remove ${ticker} from watchlist`}
      title={`Remove ${ticker}`}
      aria-disabled={pending}
      aria-busy={pending}
      tabIndex={tabIndex}
      onClick={(event) => {
        event.stopPropagation();
        if (!pending) onRemove();
      }}
      className="row-remove absolute right-2 top-3 z-10 flex h-6 w-6 items-center justify-center rounded-sm border border-line bg-raised"
    >
      <StatusShape shape={pending ? "half" : "cross"} className={pending ? "text-accent" : "text-muted"} />
    </button>
  );
}
