import type { QuoteStatus } from "./types";

/** Tick direction for a price change on a fresh quote; the first quote, no change and any non-fresh quote do not flash. */
export function flashDirection(
  previous: number | null,
  next: number | null,
  status: QuoteStatus,
): "up" | "down" | null {
  if (status !== "fresh" || previous === null || next === null || next === previous) return null;
  return next > previous ? "up" : "down";
}
