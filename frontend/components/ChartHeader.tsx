"use client";

import { formatAge } from "../lib/age";
import { statusOf } from "../lib/live-quote";
import { clockStore, connectionStore, quotesStore, useStore, useStores } from "../lib/market-store";
import { toMillis } from "../lib/quote-status";
import { useChangeCell, usePriceText } from "./quote-cells";
import { QuoteState } from "./QuoteState";
import { CONNECTION } from "./status-words";
import { StatusShape } from "./StatusShape";

const STORES = [quotesStore, clockStore];

/** Muted `Quote 7m old` text for a stale quote, from the source time on the shared clock; null otherwise. */
function staleAge(ticker: string): string | null {
  if (statusOf(ticker) !== "stale") return null;
  const quotedAt = toMillis(quotesStore.get()[ticker]?.quoted_at ?? null);
  return quotedAt === null ? null : `Quote ${formatAge(clockStore.get() - quotedAt)} old`;
}

/** Connection word with its shape; only while the stream is not delivering. */
function ConnectionWord() {
  const state = useStore(connectionStore, (c) => c.state);
  if (state !== "reconnecting" && state !== "disconnected") return null;
  const { shape, color, word } = CONNECTION[state];
  return (
    <span className="flex items-center gap-1">
      <StatusShape shape={shape} className={color} />
      <span className="sr-only">Connection</span>
      <span data-testid="chart-connection">{word}</span>
    </span>
  );
}

/** Price and change text go to the DOM on every tick; React state moves only with the status and the age text. */
function SelectedQuote({ ticker }: { ticker: string }) {
  const priceRef = usePriceText(ticker);
  const changeRef = useChangeCell(ticker);
  const status = useStores(STORES, () => statusOf(ticker));
  const age = useStores(STORES, () => staleAge(ticker));

  return (
    <>
      <div className="flex min-w-0 items-baseline gap-4">
        <span title={ticker} data-testid="chart-ticker" className="min-w-0 truncate text-sm leading-[1.2] font-semibold">
          {ticker}
        </span>
        <span
          ref={priceRef}
          data-testid="chart-price"
          data-status={status}
          className="shrink-0 text-xl leading-[1.2] font-semibold data-[status=stale]:text-muted data-[status=unavailable]:text-muted data-[waiting=true]:text-sm data-[waiting=true]:font-normal data-[waiting=true]:text-muted"
        />
        <span
          ref={changeRef}
          data-testid="chart-change"
          data-status={status}
          className="change-cell shrink-0 text-sm"
        />
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-4 text-xs">
        <ConnectionWord />
        <QuoteState status={status} testId="chart-status" />
        {age && (
          <span data-testid="chart-age" className="text-muted">
            {age}
          </span>
        )}
      </div>
    </>
  );
}

/** The 32px one-line header of the Chart panel: ticker, price and session change, then connection and quote state. */
export function ChartHeader({ ticker }: { ticker: string | null }) {
  return (
    <div
      data-testid="chart-header"
      className="flex h-8 shrink-0 items-center gap-4 overflow-hidden px-2 whitespace-nowrap"
    >
      {ticker === null ? <span className="text-sm text-muted">--</span> : <SelectedQuote ticker={ticker} />}
    </div>
  );
}
