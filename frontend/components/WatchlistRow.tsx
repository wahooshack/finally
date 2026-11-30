"use client";

import { useEffect, useRef } from "react";
import { flashDirection } from "../lib/flash";
import { formatPrice, formatSourceTime } from "../lib/format";
import { clockStore, quotesStore, useStores } from "../lib/market-store";
import { effectiveStatus, toMillis } from "../lib/quote-status";
import type { QuoteStatus } from "../lib/types";
import { StatusShape } from "./StatusShape";

const FLASH_MS = 500;

const WORD: Record<QuoteStatus, string> = {
  fresh: "Fresh",
  stale: "Stale",
  unavailable: "Unavailable",
};
const SHAPE = { fresh: "circle", stale: "half", unavailable: "ring" } as const;
const SHAPE_COLOR = { fresh: "text-up", stale: "text-accent", unavailable: "text-muted" };
const WORD_COLOR = { fresh: "text-muted", stale: "text-accent", unavailable: "text-muted" };

function statusOf(ticker: string): QuoteStatus {
  const q = quotesStore.get()[ticker];
  if (!q) return "unavailable";
  return effectiveStatus(q.status, toMillis(q.quoted_at), toMillis(q.fetched_at), clockStore.get());
}

function timeOf(ticker: string): string {
  return formatSourceTime(quotesStore.get()[ticker]?.quoted_at ?? null, new Date(clockStore.get()));
}

function titleOf(ticker: string): string | undefined {
  const q = quotesStore.get()[ticker];
  return q?.quoted_at ? `Source time ${q.quoted_at}; received ${q.fetched_at}` : undefined;
}

/** Restart the CSS fade: snap to the tint, force a reflow, then let the transition run. */
function restartFlash(el: HTMLElement, direction: "up" | "down") {
  el.dataset.flash = direction;
  el.classList.add("snap");
  void el.offsetWidth;
  el.classList.remove("snap");
}

/** Write the price text and flash straight to the DOM; the 2 Hz stream never touches React state. */
function usePriceCell(ticker: string) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current!;
    let previous: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const update = () => {
      const next = quotesStore.get()[ticker]?.price ?? null;
      const text = next === null ? "Waiting" : formatPrice(next);
      if (el.textContent !== text) el.textContent = text;
      const direction = flashDirection(previous, next, statusOf(ticker));
      previous = next;
      if (!direction) return;
      restartFlash(el, direction);
      clearTimeout(timer);
      timer = setTimeout(() => delete el.dataset.flash, FLASH_MS);
    };

    update();
    const off = quotesStore.subscribe(update);
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [ticker]);
  return ref;
}

/** One 48px watchlist row: ticker, flashing price, status word and source time. */
export function WatchlistRow({ ticker }: { ticker: string }) {
  const priceRef = usePriceCell(ticker);
  const stores = [quotesStore, clockStore];
  const status = useStores(stores, () => statusOf(ticker));
  const time = useStores(stores, () => timeOf(ticker));
  const title = useStores(stores, () => titleOf(ticker));

  return (
    <li
      data-testid={`watchlist-row-${ticker}`}
      className="relative box-border h-12 px-2 py-1 text-sm leading-5 shadow-[inset_0_-1px_0_var(--color-line-subtle)] hover:bg-raised"
    >
      <div className="flex h-5 items-center justify-between gap-2">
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
    </li>
  );
}
