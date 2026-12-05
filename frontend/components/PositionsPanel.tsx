"use client";

import { useEffect, useRef, type FocusEvent } from "react";
import { formatSignedUsd } from "../lib/format";
import { statusOf } from "../lib/live-quote";
import { clockStore, quotesStore, useStore, useStores } from "../lib/market-store";
import { portfolioStore } from "../lib/portfolio-sync";
import { valuePortfolio } from "../lib/valuation";
import { focusAfterRemoval } from "../lib/watchlist-state";
import { watchlistStore } from "../lib/watchlist-sync";
import { Panel } from "./Panel";
import { PositionRow } from "./PositionRow";
import { StatusShape } from "./StatusShape";
import { QUOTE_SHAPE, QUOTE_SHAPE_COLOR, QUOTE_WORD } from "./status-words";

const LINE = "flex flex-1 items-center justify-center p-4 text-xs text-muted";
const HEAD = "sticky top-0 z-10 box-border h-6 bg-panel p-0 px-1 text-xs leading-5 font-normal text-muted shadow-[inset_0_-1px_0_var(--color-line-subtle)]";
const STORES = [portfolioStore, quotesStore, clockStore];

/** The ticker of the position row that contains this element, or null outside the rows. */
function rowTicker(target: EventTarget): string | null {
  return (target as Element).closest?.("tr[data-ticker]")?.getAttribute("data-ticker") ?? null;
}

/** The portfolio valued against the live quotes, or null before the first portfolio response. */
export function valued() {
  const { cash, positions } = portfolioStore.get();
  if (cash === null || positions === null) return null;
  return valuePortfolio(cash, positions, (ticker) => ({
    price: quotesStore.get()[ticker]?.price ?? null,
    status: statusOf(ticker),
  }));
}

/** Profit and the aggregate valuation status in the title bar; both blank together, from one function. */
function Summary() {
  const text = useStores(STORES, () => {
    const profit = valued()?.profit ?? null;
    return profit === null ? "--" : formatSignedUsd(profit);
  });
  const status = useStores(STORES, () => valued()?.status ?? null);
  const color = text.startsWith("+") ? "text-up" : /^-\$/.test(text) ? "text-down" : "text-muted";
  return (
    <div className="flex items-center whitespace-nowrap">
      <span className="text-xs text-muted">Profit</span>
      <span data-testid="positions-profit" className={`ml-1 text-sm leading-[1.2] font-semibold ${color}`}>
        {text}
      </span>
      {status && (
        <span className="ml-2 flex items-center gap-1 text-xs">
          <StatusShape shape={QUOTE_SHAPE[status]} className={QUOTE_SHAPE_COLOR[status]} />
          <span className="sr-only">Valuation</span>
          <span data-testid="positions-valuation" data-status={status}>
            {QUOTE_WORD[status]}
          </span>
        </span>
      )}
    </div>
  );
}

/** Every holding as a 40px row; a degraded one gets a sub-row and is never hidden. */
export function PositionsPanel() {
  const positions = useStore(portfolioStore, (s) => s.positions);
  const failed = useStore(portfolioStore, (s) => s.loadFailed);
  const version = useStore(portfolioStore, (s) => s.version);
  const stale = useStore(portfolioStore, (s) => s.stale);
  const selected = useStore(watchlistStore, (s) => s.selected);
  const focused = useRef<string | null>(null);
  const shown = useRef<string[] | null>(null);

  /** Focus that moves to another element updates the remembered row; one lost to a removal stays. */
  function onBlur(event: FocusEvent<HTMLElement>) {
    if (event.relatedTarget) focused.current = rowTicker(event.relatedTarget);
  }

  /** Browsers do not reliably fire blur for a removed element, so the remembered row is the signal. */
  useEffect(() => {
    const before = shown.current;
    shown.current = positions?.map((holding) => holding.ticker) ?? null;
    if (!before || !shown.current) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const { move, target } = focusAfterRemoval(before, shown.current, focused.current);
    if (!move) return;
    const next = target
      ? document.querySelector<HTMLElement>(`[data-testid="position-select-${target}"]`)
      : document.querySelector<HTMLElement>('[data-testid="trade-ticker"]');
    next?.focus();
    focused.current = target;
  }, [positions]);

  return (
    <Panel title="Positions" id="positions" className="col-span-2 full:col-span-1" actions={<Summary />}>
      {positions === null ? (
        <div className={LINE}>{failed ? "Could not load positions. Retrying." : "Loading positions"}</div>
      ) : positions.length === 0 ? (
        <div data-testid="positions-empty" className={LINE}>
          No open positions. Use the Trade panel to buy.
        </div>
      ) : (
        <div className="relative min-h-0 flex-1 overflow-auto">
          <table
            data-testid="positions-table"
            aria-labelledby="panel-positions-title"
            data-state-version={version ?? undefined}
            data-stale={stale ? "true" : "false"}
            className="w-full min-w-72 table-fixed border-collapse"
          >
            <colgroup>
              <col className="w-16" />
              <col className="w-[88px]" />
              <col />
              <col />
              <col className="w-16" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className={`${HEAD} text-left`}>
                  Ticker
                </th>
                <th scope="col" title="Quantity over average cost" className={`${HEAD} text-right`}>
                  Qty / Avg
                </th>
                <th scope="col" className={`${HEAD} text-right`}>
                  Price
                </th>
                <th scope="col" title="Unrealized P&L over P&L percent" className={`${HEAD} text-right`}>
                  P&amp;L
                </th>
                <th scope="col" className={HEAD}>
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody onFocus={(event) => (focused.current = rowTicker(event.target))} onBlur={onBlur}>
              {positions.map((holding) => (
                <PositionRow key={holding.ticker} holding={holding} selected={holding.ticker === selected} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
