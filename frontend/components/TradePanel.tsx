"use client";

import { useState } from "react";
import { formatAge } from "../lib/age";
import { statusOf } from "../lib/live-quote";
import { clockStore, heldStore, quotesStore, useStore, useStores } from "../lib/market-store";
import { clearTradeMessage, portfolioStore, submitTrade, tradeStore } from "../lib/portfolio-sync";
import { toMillis } from "../lib/quote-status";
import { normalizeTicker } from "../lib/ticker";
import { liveRole, tradeGate, tradeRegion, type Tone } from "../lib/trade";
import type { TradeSide } from "../lib/types";
import { watchlistStore } from "../lib/watchlist-sync";
import { Panel } from "./Panel";
import { type Shape, StatusShape } from "./StatusShape";

const INPUT =
  "focus-inset h-8 w-[88px] rounded-sm border border-line bg-bg px-2 text-xs text-text placeholder:text-muted";
const BUTTON = "focus-inset h-8 w-14 rounded-sm text-xs font-semibold ";
const READY = "bg-submit text-text";
const PAUSED = "bg-raised text-muted";

const SHAPE: Record<Tone, { shape: Shape; color: string }> = {
  success: { shape: "circle", color: "text-up" },
  pending: { shape: "half", color: "text-accent" },
  error: { shape: "cross", color: "text-down" },
  info: { shape: "ring", color: "text-muted" },
};

/** The reason Buy and Sell are paused for the typed ticker, from the shared stores. */
function pausedReason(ticker: string): string | null {
  return tradeGate(
    normalizeTicker(ticker),
    new Set(watchlistStore.get().tickers ?? []),
    new Set(heldStore.get()),
    statusOf(normalizeTicker(ticker)),
  );
}

/** The ticking age of a stale quote for the typed ticker, else null. */
function staleAge(ticker: string): string | null {
  const t = normalizeTicker(ticker);
  if (statusOf(t) !== "stale") return null;
  const at = toMillis(quotesStore.get()[t]?.quoted_at ?? null);
  return at === null ? "--" : formatAge(clockStore.get() - at);
}

/** Trade bar: ticker, quantity, Buy and Sell, and the one message region. No form, so Enter sends nothing. */
export function TradePanel() {
  const [ticker, setTicker] = useState("");
  const [quantity, setQuantity] = useState("");
  const pending = useStore(tradeStore, (s) => s.pending);
  const message = useStore(tradeStore, (s) => s.message);
  const stale = useStore(portfolioStore, (s) => s.stale);
  const paused = useStores([quotesStore, clockStore, watchlistStore, heldStore], () => pausedReason(ticker));
  const age = useStores([quotesStore, clockStore], () => staleAge(ticker));
  const region = tradeRegion(message, stale, paused, age);
  const role = region ? liveRole(region.tone) : null;
  const title = region ? [region.text, region.note].filter(Boolean).join(" ") : undefined;
  const blocked = pending || paused !== null;
  const invalid = message?.tone === "error" ? message.field : null;

  async function trade(side: TradeSide) {
    if (blocked) return;
    if ((await submitTrade(ticker, side, quantity)) === "ok") setQuantity("");
  }

  const button = (side: TradeSide, label: string) => (
    <button
      type="button"
      data-testid={`trade-${side}`}
      aria-describedby="trade-message"
      aria-disabled={blocked}
      onClick={() => void trade(side)}
      className={BUTTON + (blocked ? PAUSED : READY)}
    >
      {label}
    </button>
  );

  return (
    <Panel title="Trade" id="trade" className="h-28 shrink-0">
      <div role="group" aria-labelledby="panel-trade-title" aria-busy={pending} className="px-2 pt-1">
        <div className="flex h-8 items-center gap-1">
          <input
            data-testid="trade-ticker"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-label="Ticker to trade"
            aria-invalid={invalid === "ticker"}
            aria-describedby={invalid === "ticker" ? "trade-message" : undefined}
            placeholder="Ticker"
            value={ticker}
            readOnly={pending}
            onChange={(event) => {
              clearTradeMessage();
              setTicker(event.target.value.toUpperCase());
            }}
            className={INPUT}
          />
          <input
            data-testid="trade-quantity"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            aria-label="Quantity"
            aria-invalid={invalid === "quantity"}
            aria-describedby={invalid === "quantity" ? "trade-message" : undefined}
            placeholder="Quantity"
            value={quantity}
            readOnly={pending}
            onChange={(event) => {
              clearTradeMessage();
              setQuantity(event.target.value);
            }}
            className={INPUT}
          />
          {button("buy", "Buy")}
          {button("sell", "Sell")}
        </div>
        <div
          id="trade-message"
          data-testid="trade-message"
          data-tone={region?.tone}
          className={`mt-1 flex h-10 items-start gap-1 overflow-hidden text-xs leading-5 ${
            region?.tone === "error" ? "text-down" : region?.tone === "info" ? "text-muted" : "text-text"
          }`}
        >
          {region && (
            <span className="flex h-5 items-center">
              <StatusShape shape={SHAPE[region.tone].shape} className={SHAPE[region.tone].color} />
            </span>
          )}
          <span className="line-clamp-2" title={title}>
            <span role="alert">{role === "alert" ? region?.text : ""}</span>
            <span role="status">{role === "status" ? region?.text : ""}</span>
            {region?.note && <span> {region.note}</span>}
          </span>
        </div>
      </div>
    </Panel>
  );
}
