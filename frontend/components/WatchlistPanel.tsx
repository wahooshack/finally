"use client";

import { useEffect, useState } from "react";
import { quotesStore, seedQuotes, startClock } from "../lib/market-store";
import type { QuoteFrame, WatchlistResponse } from "../lib/types";
import { Panel } from "./Panel";
import { WatchlistRow } from "./WatchlistRow";

const RETRY_MS = 3000;
const LINE = "flex flex-1 items-center justify-center p-4 text-xs text-muted";

/** Live watchlist: the REST list seeds the rows, the SSE frames feed the quote store. */
export function WatchlistPanel() {
  const [tickers, setTickers] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    async function load() {
      try {
        const response = await fetch("/api/watchlist");
        if (!response.ok) throw new Error(`status ${response.status}`);
        const body: WatchlistResponse = await response.json();
        if (cancelled) return;
        quotesStore.set(seedQuotes(quotesStore.get(), body.items));
        setTickers(body.items.map((item) => item.ticker));
        setFailed(false);
      } catch {
        if (cancelled) return;
        setFailed(true);
        retry = setTimeout(load, RETRY_MS);
      }
    }

    load();
    const stopClock = startClock();
    const source = new EventSource("/api/stream/prices");
    source.onmessage = (event) => quotesStore.set(JSON.parse(event.data) as QuoteFrame);
    return () => {
      cancelled = true;
      clearTimeout(retry);
      stopClock();
      source.close();
    };
  }, []);

  return (
    <Panel title="Watchlist" id="watchlist" className="flex-1">
      {tickers === null ? (
        <div className={LINE}>{failed ? "Could not load the watchlist. Retrying." : "Loading watchlist"}</div>
      ) : tickers.length === 0 ? (
        <div className={LINE}>No tickers on the watchlist</div>
      ) : (
        <ul data-testid="watchlist-list" className="min-h-0 flex-1 overflow-y-auto">
          {tickers.map((ticker) => (
            <WatchlistRow key={ticker} ticker={ticker} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
