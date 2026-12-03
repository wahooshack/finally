import type { TradeResponse, TradeSide } from "./types";

export type TradeAnswer = { kind: "answer"; code: number; body: TradeResponse | { detail: string } | null };
export type TradeOutcome = TradeAnswer | { kind: "network" };

/**
 * One attempt at a trade. A rejected fetch or an unreadable 200 body rejects the promise, so the
 * same-ID resend added later sees every network failure before an outcome is shown.
 */
export async function placeTrade(
  ticker: string,
  side: TradeSide,
  quantity: number,
  requestId: string = crypto.randomUUID(),
): Promise<TradeAnswer> {
  const response = await fetch("/api/portfolio/trade", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ request_id: requestId, ticker, side, quantity }),
  });
  if (response.status === 200) return { kind: "answer", code: 200, body: await response.json() };
  if (response.status === 400) {
    return { kind: "answer", code: 400, body: await response.json().catch(() => null) };
  }
  return { kind: "answer", code: response.status, body: null };
}
