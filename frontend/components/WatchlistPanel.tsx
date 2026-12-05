"use client";

import { useEffect, useRef, useState } from "react";
import { useStore } from "../lib/market-store";
import { startPortfolio } from "../lib/portfolio-sync";
import { connectStream } from "../lib/stream-client";
import { focusAfterRemoval, removeTabIndex } from "../lib/watchlist-state";
import { removeTicker, startWatchlist, watchlistStore } from "../lib/watchlist-sync";
import { AddForm } from "./AddForm";
import { Banner } from "./Banner";
import { MessageLine } from "./MessageLine";
import { Panel } from "./Panel";
import { WatchlistRow } from "./WatchlistRow";

const LINE = "flex flex-1 items-center justify-center p-4 text-xs text-muted";

/** Live watchlist: the REST list seeds the rows, the SSE frames feed the quote store. */
export function WatchlistPanel() {
  const tickers = useStore(watchlistStore, (s) => s.tickers);
  const failed = useStore(watchlistStore, (s) => s.loadFailed);
  const version = useStore(watchlistStore, (s) => s.version);
  const stale = useStore(watchlistStore, (s) => s.stale);
  const announcement = useStore(watchlistStore, (s) => s.announcement);
  const reveal = useStore(watchlistStore, (s) => s.reveal);
  const selected = useStore(watchlistStore, (s) => s.selected);
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());
  const [focused, setFocused] = useState<string | null>(null);
  const focusedRef = useRef<string | null>(null);
  const shown = useRef<string[] | null>(null);

  function focusRow(ticker: string | null) {
    focusedRef.current = ticker;
    setFocused(ticker);
  }

  async function remove(ticker: string) {
    setRemoving((current) => new Set(current).add(ticker));
    await removeTicker(ticker);
    setRemoving((current) => {
      const next = new Set(current);
      next.delete(ticker);
      return next;
    });
  }

  useEffect(() => {
    const stopList = startWatchlist();
    const stopPortfolio = startPortfolio();
    const stopStream = connectStream();
    return () => {
      stopList();
      stopPortfolio();
      stopStream();
    };
  }, []);

  /** Browsers do not reliably fire blur for a removed element, so the remembered row is the signal. */
  useEffect(() => {
    const before = shown.current;
    shown.current = tickers;
    if (!before || !tickers) return;
    const { move, target } = focusAfterRemoval(before, tickers, focusedRef.current);
    if (!move) return;
    const next = target
      ? document.querySelector<HTMLElement>(`[data-testid="row-select-${target}"]`)
      : document.querySelector<HTMLElement>('[data-testid="watchlist-add-input"]');
    next?.focus();
    focusRow(target);
  }, [tickers]);

  useEffect(() => {
    if (reveal) {
      document
        .querySelector(`[data-testid="watchlist-row-${reveal.ticker}"]`)
        ?.scrollIntoView({ block: "nearest" });
    }
  }, [reveal]);

  return (
    <Panel title="Watchlist" id="watchlist" className="flex-1" actions={<AddForm />}>
      <MessageLine />
      <Banner />
      <div role="status" data-testid="watchlist-announce" className="sr-only">
        {announcement}
      </div>
      {tickers === null ? (
        <div className={LINE}>{failed ? "Could not load the watchlist. Retrying." : "Loading watchlist"}</div>
      ) : tickers.length === 0 ? (
        <div className={LINE}>No tickers on the watchlist</div>
      ) : (
        <ul
          data-testid="watchlist-list"
          data-state-version={version ?? undefined}
          data-stale={stale ? "true" : "false"}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          {tickers.map((ticker) => (
            <WatchlistRow
              key={ticker}
              ticker={ticker}
              selected={ticker === selected}
              removing={removing.has(ticker)}
              removeTabIndex={removeTabIndex(ticker, selected, focused)}
              onRemove={() => void remove(ticker)}
              onFocusRow={() => focusRow(ticker)}
              onBlurRow={(next, row) => {
                if (!(next instanceof Node && row.contains(next))) focusRow(null);
              }}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}
