"use client";

import { useEffect, useState } from "react";

type Item = { ticker: string; price: number | null };
type Prices = Record<string, number>;

const priceFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export default function Page() {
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
    <main>
      <ul>
        {items.map(({ ticker, price }) => {
          const live = prices[ticker] ?? price;
          return (
            <li key={ticker} data-testid={`watchlist-row-${ticker}`}>
              <span>{ticker}</span>{" "}
              <span data-testid={`price-${ticker}`}>
                {live === null || live === undefined ? "Waiting" : priceFormat.format(live)}
              </span>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
