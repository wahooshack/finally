"use client";

import { useEffect } from "react";
import { useStore } from "../lib/market-store";
import { connectStream } from "../lib/stream-client";
import { startWatchlist, watchlistStore } from "../lib/watchlist-sync";
import { AddForm } from "./AddForm";
import { Banner } from "./Banner";
import { Panel } from "./Panel";
import { WatchlistRow } from "./WatchlistRow";

const LINE = "flex flex-1 items-center justify-center p-4 text-xs text-muted";

/** Live watchlist: the REST list seeds the rows, the SSE frames feed the quote store. */
export function WatchlistPanel() {
  const tickers = useStore(watchlistStore, (s) => s.tickers);
  const failed = useStore(watchlistStore, (s) => s.loadFailed);
  const message = useStore(watchlistStore, (s) => s.message);

  useEffect(() => {
    const stopList = startWatchlist();
    const stopStream = connectStream();
    return () => {
      stopList();
      stopStream();
    };
  }, []);

  return (
    <Panel title="Watchlist" id="watchlist" className="flex-1" actions={<AddForm />}>
      <div
        role="alert"
        id="watchlist-message"
        data-testid="watchlist-message"
        className={`shrink-0 overflow-hidden px-2 text-xs leading-6 ${
          message ? "h-6" : "h-0"
        } ${message?.tone === "error" ? "text-down" : "text-muted"}`}
      >
        {message?.text}
      </div>
      <Banner />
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
