import type { QuoteFrame } from "./types";

/**
 * Keep the frame entries of displayed tickers. Once a backend session is applied, entries of
 * another session are dropped too, so a late frame of an old process never shows as current.
 */
export function filterFrame(
  frame: QuoteFrame,
  keep: (ticker: string) => boolean,
  session: string | null,
): QuoteFrame {
  const kept: QuoteFrame = {};
  for (const [ticker, quote] of Object.entries(frame)) {
    if (keep(ticker) && (session === null || quote.session_id === session)) kept[ticker] = quote;
  }
  return kept;
}
