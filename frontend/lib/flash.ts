import type { QuoteStatus } from "./types";

/** RED stub: replaced by the implementation in the GREEN commit. */
export function flashDirection(
  previous: number | null,
  next: number | null,
  status: QuoteStatus,
): "up" | "down" | null {
  return "not implemented" as never;
}
