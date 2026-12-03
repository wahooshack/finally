"use client";

import { useState } from "react";
import { formatPrice } from "../lib/format";
import { placeTrade, type TradeAnswer } from "../lib/portfolio-sync";
import { normalizeTicker } from "../lib/ticker";
import type { TradeResponse, TradeSide } from "../lib/types";
import { Panel } from "./Panel";
import { StatusShape } from "./StatusShape";

const INPUT =
  "focus-inset h-8 w-[88px] rounded-sm border border-line bg-bg px-2 text-xs text-text placeholder:text-muted";
const BUTTON = "focus-inset h-8 w-14 rounded-sm bg-submit text-xs font-semibold text-text";

interface Message {
  text: string;
  tone: "success" | "error";
}

/** The inline text for one answer of the trade route. */
function answerMessage(answer: TradeAnswer): Message {
  if (answer.code === 200) {
    const { trade, position } = answer.body as TradeResponse;
    const verb = trade.side === "buy" ? "Bought" : "Sold";
    const closed = position === null && trade.side === "sell" ? " Position closed." : "";
    return {
      text: `${verb} ${String(trade.quantity)} ${trade.ticker} at ${formatPrice(trade.price)}.${closed}`,
      tone: "success",
    };
  }
  if (answer.code === 400 && answer.body && "detail" in answer.body) {
    return { text: answer.body.detail, tone: "error" };
  }
  return { text: `Trade failed (${answer.code}). Try again.`, tone: "error" };
}

/** Trade bar: ticker, quantity, Buy and Sell, and the one message region. No form, so Enter sends nothing. */
export function TradePanel() {
  const [ticker, setTicker] = useState("");
  const [quantity, setQuantity] = useState("");
  const [message, setMessage] = useState<Message | null>(null);

  async function trade(side: TradeSide) {
    let next: Message;
    try {
      next = answerMessage(await placeTrade(normalizeTicker(ticker), side, Number(quantity.trim())));
    } catch {
      next = { text: "Trade status unknown. Check Positions before retrying.", tone: "error" };
    }
    setMessage(next);
    if (next.tone === "success") setQuantity("");
  }

  return (
    <Panel title="Trade" id="trade" className="h-28 shrink-0">
      <div role="group" aria-labelledby="panel-trade-title" className="px-2 pt-1">
        <div className="flex h-8 items-center gap-1">
          <input
            data-testid="trade-ticker"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-label="Ticker to trade"
            placeholder="Ticker"
            value={ticker}
            onChange={(event) => {
              setMessage(null);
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
            placeholder="Quantity"
            value={quantity}
            onChange={(event) => {
              setMessage(null);
              setQuantity(event.target.value);
            }}
            className={INPUT}
          />
          <button
            type="button"
            data-testid="trade-buy"
            aria-describedby="trade-message"
            onClick={() => void trade("buy")}
            className={BUTTON}
          >
            Buy
          </button>
          <button
            type="button"
            data-testid="trade-sell"
            aria-describedby="trade-message"
            onClick={() => void trade("sell")}
            className={BUTTON}
          >
            Sell
          </button>
        </div>
        <div
          role="alert"
          id="trade-message"
          data-testid="trade-message"
          data-tone={message?.tone}
          className={`mt-1 flex h-10 items-start gap-1 overflow-hidden text-xs leading-5 ${
            message?.tone === "error" ? "text-down" : "text-text"
          }`}
        >
          {message && (
            <>
              <span className="flex h-5 items-center">
                <StatusShape
                  shape={message.tone === "success" ? "circle" : "cross"}
                  className={message.tone === "success" ? "text-up" : "text-down"}
                />
              </span>
              <span className="line-clamp-2" title={message.text}>
                {message.text}
              </span>
            </>
          )}
        </div>
      </div>
    </Panel>
  );
}
