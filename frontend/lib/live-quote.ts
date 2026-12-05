import { clockStore, quotesStore } from "./market-store";
import { effectiveStatus, toMillis } from "./quote-status";
import type { QuoteStatus } from "./types";

/** The status a ticker shows now: the quote's own, aged by the shared clock. */
export function statusOf(ticker: string): QuoteStatus {
  const q = quotesStore.get()[ticker];
  if (!q) return "unavailable";
  return effectiveStatus(q.status, toMillis(q.quoted_at), toMillis(q.fetched_at), clockStore.get());
}
