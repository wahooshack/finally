"use client";

import { useEffect, useState } from "react";
import { Panel } from "./Panel";

type Item = { ticker: string; price: number | null };
type Prices = Record<string, number>;

const priceFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Live watchlist: REST list plus SSE prices. Plan 01-07 replaces the row content. */
export function WatchlistPanel() {
  const [items, setItems] = useState<Item[]>([]);
  const [prices, setPrices] = useState<Prices>({});

  useEffect(() => {
    fetch("/api/watchlist")
      .then((r) => r.json())
      .then((body) => setItems(body.items));
    const source = new EventSource("/api/stream/prices");
    source.onmessage = (e) => {
      const quotes: Record<string, { price: number }> = JSON.parse(e.data);
      setPrices(Object.fromEntries(Object.entries(quotes).map(([t, q]) => [t, q.price])));
    };
    return () => source.close();
  }, []);

  return (
    <Panel title="Watchlist" id="watchlist" className="flex-1">
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {items.map(({ ticker, price }) => {
          const live = prices[ticker] ?? price;
          return (
            <li
              key={ticker}
              data-testid={`watchlist-row-${ticker}`}
              className="flex h-12 items-center justify-between px-2 shadow-[inset_0_-1px_0_var(--color-line-subtle)] hover:bg-raised"
            >
              <span className="text-sm font-semibold">{ticker}</span>
              <span data-testid={`price-${ticker}`} className="text-sm">
                {live === null || live === undefined ? "Waiting" : priceFormat.format(live)}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
