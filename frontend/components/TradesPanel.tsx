"use client";

import { useEffect } from "react";
import { formatPrice, formatQuantity, formatUsd } from "../lib/format";
import { useStore } from "../lib/market-store";
import { startTrades, tradesStore } from "../lib/trades-sync";
import type { TradeRow } from "../lib/types";
import { Panel } from "./Panel";

const LINE = "flex flex-1 items-center justify-center p-4 text-xs text-muted";
const HEAD =
  "sticky top-0 z-10 box-border h-6 bg-panel p-0 px-1 text-xs leading-5 font-normal text-muted shadow-[inset_0_-1px_0_var(--color-line-subtle)]";
const CELL = "h-6 px-1 text-xs";
const COLUMNS = ["Time", "Ticker", "Side", "Qty", "Price", "Total"] as const;

const two = (n: number) => String(n).padStart(2, "0");

/** Local 24-hour time of an executed_at timestamp. */
function clockTime(iso: string): string {
  const at = new Date(iso);
  return `${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`;
}

function Row({ trade }: { trade: TradeRow }) {
  const buy = trade.side === "buy";
  return (
    <tr className="border-b border-line-subtle">
      <td className={`${CELL} text-muted`}>{clockTime(trade.executed_at)}</td>
      <td className={`${CELL} font-semibold`}>{trade.ticker}</td>
      <td className={`${CELL} ${buy ? "text-up" : "text-down"}`}>{buy ? "Buy" : "Sell"}</td>
      <td className={`${CELL} text-right`}>{formatQuantity(trade.quantity)}</td>
      <td className={`${CELL} text-right`}>{formatPrice(trade.price)}</td>
      <td className={`${CELL} text-right`}>{formatUsd(trade.total)}</td>
    </tr>
  );
}

/** The latest 50 trades, newest first, manual and chat alike. */
export function TradesPanel() {
  const trades = useStore(tradesStore, (s) => s.trades);
  useEffect(() => startTrades(), []);

  return (
    <Panel title="Trades" id="trades" className="col-span-2 full:col-span-1">
      {trades === null ? (
        <div className={LINE}>Loading trades</div>
      ) : trades.length === 0 ? (
        <div className={LINE}>No trades yet</div>
      ) : (
        <div className="relative min-h-0 flex-1 overflow-auto">
          <table aria-labelledby="panel-trades-title" className="w-full border-collapse">
            <thead>
              <tr>
                {COLUMNS.map((name, i) => (
                  <th key={name} scope="col" className={`${HEAD} ${i < 3 ? "text-left" : "text-right"}`}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {trades.map((trade) => (
                <Row key={trade.id} trade={trade} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
