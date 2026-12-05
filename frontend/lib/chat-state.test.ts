import { describe, expect, it } from "vitest";
import { actionLine, bound, counterState, isRunning, nextStep, STARTER_PROMPTS } from "./chat-state";
import type { ChatAction, ChatMessage } from "./types";

function action(over: Partial<ChatAction>): ChatAction {
  return {
    action_id: "a0",
    type: "trade",
    ticker: "AAPL",
    side: "buy",
    quantity: 1,
    status: "executed",
    result: { trade_id: "t", price: 190.5, state_version: 1 },
    error: null,
    ...over,
  };
}

function message(sequence: number, over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: `m${sequence}`,
    sequence,
    request_id: `r${sequence}`,
    role: sequence % 2 ? "user" : "assistant",
    content: "x",
    status: sequence % 2 ? null : "completed",
    actions: sequence % 2 ? null : [],
    created_at: "2026-12-04T00:00:00.000Z",
    ...over,
  };
}

describe("counterState", () => {
  it("counts code points, so 4000 emoji are within the limit", () => {
    expect(counterState("😀".repeat(4000))).toEqual({ count: 4000, over: false, empty: false });
  });
  it("is over at 4001 code points", () => {
    expect(counterState("😀".repeat(4001)).over).toBe(true);
  });
  it("treats whitespace only as empty", () => {
    expect(counterState("  \n ").empty).toBe(true);
  });
});

describe("actionLine", () => {
  it("names an executed buy with its fill price", () => {
    expect(actionLine(action({}))).toBe("Executed: Bought 1 AAPL at $190.50");
  });
  it("names an executed sell with fractional quantity", () => {
    const sell = action({ side: "sell", quantity: 0.5, result: { trade_id: "t", price: 1234.5, state_version: 2 } });
    expect(actionLine(sell)).toBe("Executed: Sold 0.5 AAPL at $1,234.50");
  });
  it("names watchlist outcomes", () => {
    const add = action({ type: "watchlist_add", ticker: "AMD", side: undefined, quantity: undefined, result: { status: "added", state_version: 2 } });
    const same = { ...add, result: { status: "unchanged", state_version: 2 } };
    const remove = action({ type: "watchlist_remove", ticker: "NFLX", side: undefined, quantity: undefined, result: { status: "removed", state_version: 3 } });
    expect(actionLine(add)).toBe("Executed: Added AMD to the watchlist");
    expect(actionLine(same)).toBe("Executed: AMD was already on the watchlist");
    expect(actionLine(remove)).toBe("Executed: Removed NFLX from the watchlist");
  });
  it("shows the backend reason for a rejection", () => {
    const rejected = action({ status: "rejected", result: null, error: { code: "insufficient_cash", detail: "Not enough cash." } });
    expect(actionLine(rejected)).toBe("Rejected: Not enough cash.");
  });
  it("names skipped and pending actions by verb and ticker", () => {
    expect(actionLine(action({ status: "skipped", result: null, side: "sell" }))).toBe("Skipped: Sell AAPL");
    const pending = action({ type: "watchlist_add", ticker: "AMD", status: "pending", result: null });
    expect(actionLine(pending)).toBe("Pending: Add AMD");
  });
});

describe("nextStep", () => {
  it("is done on 200", () => expect(nextStep({ kind: "response", status: 200 })).toBe("done"));
  it("waits while the same request is still running", () =>
    expect(nextStep({ kind: "response", status: 409, detail: "chat request still running" })).toBe("wait"));
  it("errors when another request is active", () =>
    expect(nextStep({ kind: "response", status: 409, detail: "another chat request is running" })).toBe("error"));
  it("errors on a network failure", () => expect(nextStep({ kind: "network" })).toBe("error"));
  it("errors on a validation failure", () => expect(nextStep({ kind: "response", status: 422, detail: "x" })).toBe("error"));
});

describe("bound and isRunning", () => {
  it("keeps the last 50 messages", () => {
    const kept = bound(Array.from({ length: 60 }, (_, i) => message(i + 1)));
    expect(kept.map((m) => m.sequence)).toEqual(Array.from({ length: 50 }, (_, i) => i + 11));
  });
  it("detects a running last assistant message", () => {
    expect(isRunning([message(1), message(2, { status: "running" })])).toBe(true);
    expect(isRunning([message(1), message(2)])).toBe(false);
    expect(isRunning([])).toBe(false);
  });
  it("offers the three fixed starter prompts", () => {
    expect(STARTER_PROMPTS).toEqual([
      "How diversified is my portfolio?",
      "Buy 1 share of the top mover on my watchlist",
      "Add AMD to my watchlist",
    ]);
  });
});
