"use client";

import { useEffect } from "react";
import { useStore } from "../lib/market-store";
import { connectStream } from "../lib/stream-client";
import { startWatchlist, watchlistStore } from "../lib/watchlist-sync";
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

  useEffect(() => {
    const stopList = startWatchlist();
    const stopStream = connectStream();
    return () => {
      stopList();
      stopStream();
    };
  }, []);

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
            <WatchlistRow key={ticker} ticker={ticker} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
