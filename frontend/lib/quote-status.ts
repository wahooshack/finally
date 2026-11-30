import type { QuoteStatus } from "./types";

/** RED stub: replaced by the implementation in the GREEN commit. */
export function toMillis(iso: string | null): number | null {
  return "not implemented" as never;
}

/** RED stub: replaced by the implementation in the GREEN commit. */
export function effectiveStatus(
  server: QuoteStatus,
  quotedAt: number | null,
  fetchedAt: number | null,
  now: number,
): QuoteStatus {
  return "not implemented" as never;
}
