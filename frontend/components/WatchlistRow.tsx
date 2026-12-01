"use client";

import { formatSourceTime } from "../lib/format";
import { clockStore, quotesStore, useStores } from "../lib/market-store";
import type { QuoteStatus } from "../lib/types";
import { statusOf, useChangeCell, usePriceCell } from "./quote-cells";
import { StatusShape } from "./StatusShape";

const WORD: Record<QuoteStatus, string> = {
  fresh: "Fresh",
  stale: "Stale",
  unavailable: "Unavailable",
};
const SHAPE = { fresh: "circle", stale: "half", unavailable: "ring" } as const;
const SHAPE_COLOR = { fresh: "text-up", stale: "text-accent", unavailable: "text-muted" };
const WORD_COLOR = { fresh: "text-muted", stale: "text-accent", unavailable: "text-muted" };

function timeOf(ticker: string): string {
  return formatSourceTime(quotesStore.get()[ticker]?.quoted_at ?? null, new Date(clockStore.get()));
}

function titleOf(ticker: string): string | undefined {
  const q = quotesStore.get()[ticker];
  return q?.quoted_at ? `Source time ${q.quoted_at}; received ${q.fetched_at}` : undefined;
}

/** One 48px watchlist row: a left block with two lines and a reserved 72 x 40 sparkline slot. */
export function WatchlistRow({ ticker }: { ticker: string }) {
  const priceRef = usePriceCell(ticker);
  const changeRef = useChangeCell(ticker);
  const stores = [quotesStore, clockStore];
  const status = useStores(stores, () => statusOf(ticker));
  const time = useStores(stores, () => timeOf(ticker));
  const title = useStores(stores, () => titleOf(ticker));

  return (
    <li
      data-testid={`watchlist-row-${ticker}`}
      className="relative box-border flex h-12 gap-2 px-2 py-1 text-sm leading-5 shadow-[inset_0_-1px_0_var(--color-line-subtle)] hover:bg-raised"
    >
      <div className="min-w-0 flex-1">
        <div className="flex h-5 items-center gap-2">
          <span title={ticker} className="min-w-0 flex-1 truncate font-semibold">
            {ticker}
          </span>
          <span className="price-group flex shrink-0 items-center">
            <span aria-hidden="true" className="relative mr-1 h-2 w-2 shrink-0">
              <StatusShape shape="up" className="tick tick-up absolute inset-0 text-up" />
              <StatusShape shape="down" className="tick tick-down absolute inset-0 text-down" />
            </span>
            <span className="sr-only">Price</span>
            <span
              ref={priceRef}
              data-testid={`price-${ticker}`}
              data-status={status}
              className="price-cell min-w-22 whitespace-nowrap text-right"
            />
          </span>
          <span className="flex w-16 shrink-0 items-center justify-end overflow-hidden whitespace-nowrap">
            <span className="sr-only">Session change</span>
            <span
              ref={changeRef}
              data-testid={`row-change-${ticker}`}
              data-status={status}
              className="change-cell text-right"
            />
          </span>
        </div>
        <div className="flex h-5 items-center justify-between gap-2 text-xs">
          <span className="flex items-center gap-1">
            <StatusShape shape={SHAPE[status]} className={SHAPE_COLOR[status]} />
            <span className="sr-only">Status</span>
            <span data-testid={`row-status-${ticker}`} className={WORD_COLOR[status]}>
              {WORD[status]}
            </span>
          </span>
          <span className="flex items-center">
            <span className="sr-only">Source time</span>
            <span data-testid={`quote-time-${ticker}`} title={title} className="text-muted">
              {time}
            </span>
          </span>
        </div>
      </div>
      <div
        aria-hidden="true"
        data-testid={`row-sparkline-${ticker}`}
        className="h-10 w-18 shrink-0"
      />
    </li>
  );
}
