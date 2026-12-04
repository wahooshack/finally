import { describe, expect, it } from "vitest";
import type { TradeAnswer, TradeOutcome } from "./portfolio-sync";
import {
  inputMessage,
  liveRole,
  parseQuantity,
  pendingMessage,
  refetchAfter,
  tradeGate,
  tradeOutcomeMessage,
  tradeRegion,
  type TradeMessage,
} from "./trade";
import type { TradeResponse } from "./types";

const LONG = "ABCDEFGHIJ";
const NETWORK: TradeOutcome = { kind: "network" };
const none: ReadonlySet<string> = new Set();

function filled(overrides: Partial<TradeResponse> & { quantity?: number; price?: number } = {}): TradeAnswer {
  const { quantity = 1, price = 190.5, ...rest } = overrides;
  const body: TradeResponse = {
    request_id: "r",
    status: "executed",
    state_version: 1,
    trade: {
      id: "t",
      ticker: "AAPL",
      side: "buy",
      quantity,
      price,
      total: quantity * price,
      executed_at: "2026-11-16T15:00:01.000Z",
      quoted_at: "2026-11-16T15:00:00.000Z",
      fetched_at: "2026-11-16T15:00:00.000Z",
    },
    cash_balance: 0,
    position: { ticker: "AAPL", quantity, avg_cost: price },
    watchlist_added: false,
    ...rest,
  };
  return { kind: "answer", code: 200, body };
}

function answer(code: number, detail?: string): TradeAnswer {
  return { kind: "answer", code, body: detail === undefined ? null : { detail } };
}

describe("parseQuantity", () => {
  it.each([
    ["1", 1],
    ["0.5", 0.5],
    [".5", 0.5],
    ["1.", 1],
    [" 2 ", 2],
    ["1000000000000", 1e12],
  ])("accepts %j", (text, value) => {
    expect(parseQuantity(text)).toEqual({ value });
  });

  it("asks for a quantity when empty", () => {
    expect(parseQuantity("")).toEqual({ error: "Enter a quantity." });
    expect(parseQuantity("   ")).toEqual({ error: "Enter a quantity." });
  });

  it.each(["0", "0.0", "-1", "1e5", "0x10", "Infinity", "1,000", "abc", "1.2.3", "+1"])("rejects %j", (text) => {
    expect(parseQuantity(text)).toEqual({ error: "Quantity must be a number above 0." });
  });

  it("rejects a value above the cap", () => {
    expect(parseQuantity("1000000000001")).toEqual({ error: "Quantity is at most 1,000,000,000,000." });
    expect(parseQuantity("9".repeat(400))).toEqual({ error: "Quantity is at most 1,000,000,000,000." });
  });
});

describe("inputMessage", () => {
  it("names the ticker first", () => {
    expect(inputMessage("", "")).toEqual({ text: "Enter a ticker.", tone: "error", field: "ticker" });
    expect(inputMessage("12", "1")).toEqual({
      text: "Tickers are 1 to 10 letters or dots.",
      tone: "error",
      field: "ticker",
    });
  });

  it("names the quantity when the ticker is fine", () => {
    expect(inputMessage("aapl", "")).toEqual({ text: "Enter a quantity.", tone: "error", field: "quantity" });
    expect(inputMessage(" AAPL ", "1e5")).toEqual({
      text: "Quantity must be a number above 0.",
      tone: "error",
      field: "quantity",
    });
  });

  it("is null when both are valid", () => {
    expect(inputMessage("aapl", "1.5")).toBeNull();
  });
});

describe("tradeGate", () => {
  const watched = new Set(["AAPL", "MSFT"]);
  const held = new Set(["TSLA"]);

  it("never pauses an empty or invalid ticker", () => {
    expect(tradeGate("", watched, held, "unavailable")).toBeNull();
    expect(tradeGate("12", watched, held, "stale")).toBeNull();
  });

  it("never pauses an untracked ticker, so the server's reason stays reachable", () => {
    expect(tradeGate("PYPL", watched, held, "unavailable")).toBeNull();
  });

  it("does not pause a fresh watched or held ticker", () => {
    expect(tradeGate("AAPL", watched, held, "fresh")).toBeNull();
    expect(tradeGate("TSLA", watched, held, "fresh")).toBeNull();
  });

  it("pauses an unavailable quote", () => {
    expect(tradeGate("msft", watched, held, "unavailable")).toBe("No MSFT quote yet. Trading paused.");
  });

  it("pauses a stale quote with age-free text, for a held ticker too", () => {
    expect(tradeGate("AAPL", watched, held, "stale")).toBe("AAPL quote is stale. Trading paused.");
    expect(tradeGate("TSLA", watched, held, "stale")).toBe("TSLA quote is stale. Trading paused.");
  });

  it("accepts empty sets", () => {
    expect(tradeGate("AAPL", none, none, "stale")).toBeNull();
  });
});

describe("pendingMessage", () => {
  it("reads Buying and Selling with the pending tone", () => {
    expect(pendingMessage("buy", "AAPL")).toEqual({ text: "Buying AAPL", tone: "pending", field: null });
    expect(pendingMessage("sell", "AAPL")).toEqual({ text: "Selling AAPL", tone: "pending", field: null });
  });
});

describe("tradeOutcomeMessage", () => {
  const text = (side: "buy" | "sell", outcome: TradeOutcome) => tradeOutcomeMessage(side, "AAPL", outcome);

  it("reports a buy", () => {
    expect(text("buy", filled())).toEqual({ text: "Bought 1 AAPL at 190.50.", tone: "success", field: null });
  });

  it("adds the watchlist suffix on a buy only when the server added the ticker", () => {
    expect(text("buy", filled({ watchlist_added: true })).text).toBe("Bought 1 AAPL at 190.50. Added to watchlist.");
  });

  it("reports a sell with and without a remaining position", () => {
    const sold = filled();
    if (sold.kind === "answer" && sold.body && "trade" in sold.body) sold.body.trade.side = "sell";
    expect(text("sell", sold).text).toBe("Sold 1 AAPL at 190.50.");
    const closed = filled({ position: null });
    if (closed.kind === "answer" && closed.body && "trade" in closed.body) closed.body.trade.side = "sell";
    expect(text("sell", closed).text).toBe("Sold 1 AAPL at 190.50. Position closed.");
  });

  it("formats quantity and price", () => {
    expect(text("buy", filled({ quantity: 0.1 + 0.2, price: 1234.5 })).text).toBe("Bought 0.3 AAPL at 1,234.50.");
  });

  it("passes a 400 detail through verbatim", () => {
    expect(text("buy", answer(400, "Not enough cash to buy that much AAPL. Buy fewer shares."))).toEqual({
      text: "Not enough cash to buy that much AAPL. Buy fewer shares.",
      tone: "error",
      field: null,
    });
  });

  it("maps the other statuses", () => {
    expect(text("buy", answer(422)).text).toBe("Trade not sent. Check the ticker and quantity.");
    expect(text("buy", answer(409)).text).toBe("Trade not placed. Reload the page.");
    expect(text("buy", answer(503)).text).toBe("Trade not placed: busy. Try again.");
    expect(text("buy", answer(500)).text).toBe("Trade failed (500). Try again.");
    expect(text("buy", answer(404)).text).toBe("Trade failed (404). Try again.");
    expect(text("buy", answer(400)).text).toBe("Trade failed (400). Try again.");
  });

  it("says the status is unknown after a network failure, never that it failed", () => {
    const message = text("buy", NETWORK);
    expect(message).toEqual({
      text: "Trade status unknown. Check Positions before retrying.",
      tone: "error",
      field: null,
    });
    expect(message.text).not.toMatch(/fail/i);
  });

  it("keeps every message within 69 characters for the longest ticker and quantity", () => {
    const details = [
      `${LONG} is not on the watchlist. Add it and wait for a quote.`,
      `You hold no ${LONG}. Choose a ticker you own.`,
      `No quote for ${LONG} yet. Wait for a price, then retry.`,
      `The ${LONG} quote is stale. Wait for a fresh price, then retry.`,
      `Not enough cash to buy that much ${LONG}. Buy fewer shares.`,
      `Not enough ${LONG} to sell. Sell fewer or use Sell all.`,
      "Quantity too small to change the balance. Increase it.",
    ];
    for (const detail of details) {
      const message = tradeOutcomeMessage("buy", LONG, answer(400, detail));
      expect(message.text).toBe(detail);
      expect(message.text.length).toBeLessThanOrEqual(69);
    }

    const quantity = 12345678.1234567;
    const body = filled({ quantity, price: 190.5, watchlist_added: true });
    if (body.kind === "answer" && body.body && "trade" in body.body) body.body.trade.ticker = LONG;
    const bought = tradeOutcomeMessage("buy", LONG, body);
    expect(bought.text.length).toBeLessThanOrEqual(69);
    expect(pendingMessage("buy", LONG).text.length).toBeLessThanOrEqual(69);
  });
});

describe("liveRole", () => {
  it("interrupts only for errors", () => {
    expect(liveRole("error")).toBe("alert");
    expect(liveRole("success")).toBe("status");
    expect(liveRole("pending")).toBe("status");
    expect(liveRole("info")).toBe("status");
  });
});

describe("tradeRegion", () => {
  const message: TradeMessage = { text: "Enter a ticker.", tone: "error", field: "ticker" };
  const stale = "AAPL quote is stale. Trading paused.";

  it("shows the message first, without a note", () => {
    expect(tradeRegion(message, true, "paused", "1m")).toEqual({ text: "Enter a ticker.", tone: "error", note: null });
  });

  it("shows the not-refreshed warning next, then the paused reason with its age note, then nothing", () => {
    expect(tradeRegion(null, true, stale, "1m")).toEqual({
      text: "Positions not refreshed. Retrying.",
      tone: "error",
      note: null,
    });
    expect(tradeRegion(null, false, stale, "1m")).toEqual({ text: stale, tone: "info", note: "Quote age 1m." });
    expect(tradeRegion(null, false, null, null)).toBeNull();
  });

  it("has no note when there is no age", () => {
    expect(tradeRegion(null, false, "No AAPL quote yet. Trading paused.", null)).toEqual({
      text: "No AAPL quote yet. Trading paused.",
      tone: "info",
      note: null,
    });
  });

  it("brings a hidden item back when the one above clears", () => {
    expect(tradeRegion(message, false, "No AAPL quote yet. Trading paused.", null)?.tone).toBe("error");
    expect(tradeRegion(null, false, "No AAPL quote yet. Trading paused.", null)?.tone).toBe("info");
  });
});

describe("refetchAfter", () => {
  it("refetches after a 200, a 500, a 502 and a network failure", () => {
    expect(refetchAfter(filled())).toBe(true);
    expect(refetchAfter(answer(500))).toBe(true);
    expect(refetchAfter(answer(502))).toBe(true);
    expect(refetchAfter(NETWORK)).toBe(true);
  });

  it("does not refetch after a 400, 409, 422 or 503", () => {
    for (const code of [400, 409, 422, 503]) expect(refetchAfter(answer(code))).toBe(false);
  });
});
