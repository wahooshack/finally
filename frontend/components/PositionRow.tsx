"use client";

import { formatAge } from "../lib/age";
import { formatChange, formatPnl, formatPrice, formatQuantity } from "../lib/format";
import { statusOf } from "../lib/live-quote";
import { clockStore, quotesStore, useStore, useStores } from "../lib/market-store";
import { sellAll, tradeStore } from "../lib/portfolio-sync";
import { toMillis } from "../lib/quote-status";
import type { Holding } from "../lib/types";
import { rowValues, type RowValues } from "../lib/valuation";
import { select } from "../lib/watchlist-sync";
import { StatusShape } from "./StatusShape";

const STORES = [quotesStore, clockStore];
const CELL = "box-border h-10 p-0 px-1 align-middle";
/** The Action cell has no side padding: the 64px Sell all button fills its 64px column exactly. */
const FLUSH = "box-border h-10 p-0 align-middle";
const LINE = "h-5 truncate leading-5";
const SHADOW = "shadow-[inset_0_-1px_0_var(--color-line-subtle)]";
const BAR =
  "group-data-[selected=true]:shadow-[inset_4px_0_0_var(--color-primary),inset_0_-1px_0_var(--color-line-subtle)]";

/** The holding valued against its latest quote, judged by the effective (locally aged) status. */
function valuesOf(holding: Holding): RowValues {
  const { ticker } = holding;
  return rowValues(holding, { price: quotesStore.get()[ticker]?.price ?? null, status: statusOf(ticker) });
}

function useValue(holding: Holding, text: (values: RowValues) => string): string {
  return useStores(STORES, () => text(valuesOf(holding)));
}

/** The sign of a formatted amount: the non-colour cue is the text itself, the colour follows it. */
function signOf(text: string): "up" | "down" | "flat" {
  if (text.startsWith("+")) return "up";
  return /^-\d/.test(text) ? "down" : "flat";
}

const dash = (text: (value: number) => string) => (value: number | null) => (value === null ? "--" : text(value));
const priceText = dash(formatPrice);
const pnlText = dash(formatPnl);
const percentText = (value: number | null) => formatChange(value);

/** Amount or percent coloured by sign, muted when `--`, zero or not fresh (the change-cell rule). */
function SignedLine({ testId, label, text, status }: { testId: string; label: string; text: string; status: string }) {
  return (
    <div className={LINE}>
      <span className="sr-only">{label}</span>
      <span data-testid={testId} data-sign={signOf(text)} data-status={status} className="change-cell">
        {text}
      </span>
    </div>
  );
}

function StatusLine({ holding, status }: { holding: Holding; status: string }) {
  const { ticker } = holding;
  const age = useStores(STORES, () => {
    const now = clockStore.get();
    return formatAge(now - (toMillis(quotesStore.get()[ticker]?.quoted_at ?? null) ?? now));
  });
  const stale = status === "stale";
  const id = `position-status-text-${ticker}`;
  return (
    <tr className="bg-panel">
      <td
        colSpan={5}
        data-testid={`position-status-${ticker}`}
        data-status={status}
        className={`box-border h-6 p-0 px-1 text-xs leading-5 ${SHADOW}`}
      >
        <div className="flex h-6 items-center gap-1">
          <StatusShape shape={stale ? "half" : "ring"} className={stale ? "text-accent" : "text-muted"} />
          {stale ? (
            <span id={id}>
              <span className="text-accent">Stale,</span>
              <span className="text-muted">{` ${age} old. Indicative. Trading paused.`}</span>
            </span>
          ) : (
            <span id={id} className="text-muted">
              Unavailable. No quote yet. Trading paused.
            </span>
          )}
        </div>
      </td>
    </tr>
  );
}

const SELL_ALL = "focus-inset h-8 w-16 rounded-sm border border-line bg-raised text-xs font-semibold ";

/** Closes the holding at once; paused while a trade is pending or the quote is not fresh, and says why through aria-describedby. */
function SellAllButton({ ticker, status }: { ticker: string; status: string }) {
  const pending = useStore(tradeStore, (s) => s.pending);
  const pressed = useStore(tradeStore, (s) => s.pressed === ticker);
  const blocked = pending || status !== "fresh";
  const label = pending && pressed ? "Selling" : "Sell all";
  const reason = status !== "fresh" ? `position-status-text-${ticker}` : pending ? "trade-message" : undefined;
  return (
    <button
      type="button"
      data-testid={`position-sell-all-${ticker}`}
      aria-label={`${label} ${ticker}`}
      aria-describedby={reason}
      aria-disabled={blocked}
      onClick={(event) => {
        event.stopPropagation();
        if (!blocked) void sellAll(ticker);
      }}
      className={SELL_ALL + (blocked ? "text-muted" : "text-text hover:bg-line")}
    >
      {label}
    </button>
  );
}

/** One 40px holding: two stacked lines per cell, each value reads its own quote so a tick re-renders only what changed. */
export function PositionRow({ holding, selected }: { holding: Holding; selected: boolean }) {
  const { ticker, quantity } = holding;
  const status = useStores(STORES, () => statusOf(ticker));
  const avg = formatPrice(holding.avg_cost);
  const price = useValue(holding, (v) => priceText(v.price));
  const pnl = useValue(holding, (v) => pnlText(v.pnl));
  const percent = useValue(holding, (v) => percentText(v.pnlPercent));

  return (
    <>
      <tr
        data-testid={`position-row-${ticker}`}
        data-ticker={ticker}
        data-selected={selected ? "true" : undefined}
        data-status={status}
        onClick={() => select(ticker)}
        className="group cursor-pointer text-xs hover:bg-raised data-[selected=true]:bg-raised"
      >
        <td className={`${CELL} ${SHADOW} ${BAR}`}>
          <button
            type="button"
            data-testid={`position-select-${ticker}`}
            title={ticker}
            aria-current={selected ? "true" : undefined}
            className="row-select block h-5 w-full cursor-pointer truncate text-left leading-5 font-semibold"
          >
            {ticker}
            <span className="sr-only"> chart</span>
          </button>
        </td>
        <td className={`${CELL} ${SHADOW} text-right`}>
          <div className={LINE}>
            <span className="sr-only">Quantity</span>
            <span data-testid={`position-qty-${ticker}`} title={`Quantity ${String(quantity)}`}>
              {formatQuantity(quantity)}
            </span>
          </div>
          <div className={`${LINE} text-muted`}>
            <span className="sr-only">Average cost</span>
            <span data-testid={`position-avg-${ticker}`}>{avg}</span>
          </div>
        </td>
        <td className={`${CELL} ${SHADOW} text-right`}>
          <div className={`${LINE} ${status === "fresh" ? "" : "text-muted"}`}>
            <span className="sr-only">Current price</span>
            <span data-testid={`position-price-${ticker}`}>{price}</span>
          </div>
        </td>
        <td className={`${CELL} ${SHADOW} text-right`}>
          <SignedLine testId={`position-pnl-${ticker}`} label="Unrealized P&L" text={pnl} status={status} />
          <SignedLine testId={`position-pnl-pct-${ticker}`} label="P&L percent" text={percent} status={status} />
        </td>
        <td className={`${FLUSH} ${SHADOW} text-center`}>
          <SellAllButton ticker={ticker} status={status} />
        </td>
      </tr>
      {status !== "fresh" && <StatusLine holding={holding} status={status} />}
    </>
  );
}
