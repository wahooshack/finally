import type { QuoteStatus } from "./types";

const MAX_FETCH_AGE_MS = 60_000;
const MAX_SOURCE_AGE_MS = 86_400_000;

/** RFC 3339 string to epoch milliseconds; the one place the browser parses a contract time. */
export function toMillis(iso: string | null): number | null {
  return iso === null ? null : Date.parse(iso);
}

/**
 * The worse of the server status and a local age check on the browser clock.
 * Never upgrades: a server stale or unavailable status is returned as is, and a
 * receipt time ahead of the browser clock counts as age zero.
 */
export function effectiveStatus(
  server: QuoteStatus,
  quotedAt: number | null,
  fetchedAt: number | null,
  now: number,
): QuoteStatus {
  if (server !== "fresh" || quotedAt === null || fetchedAt === null) return server;
  const tooOld = now - fetchedAt > MAX_FETCH_AGE_MS || now - quotedAt > MAX_SOURCE_AGE_MS;
  return tooOld ? "stale" : "fresh";
}
