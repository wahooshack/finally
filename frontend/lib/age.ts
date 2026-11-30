import { toMillis } from "./quote-status";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Whole units of the largest step that fits: 42s, 7m, 5h, 2d. Negative ages count as 0s. */
export function formatAge(ms: number): string {
  if (ms < MINUTE) return `${Math.floor(Math.max(ms, 0) / SECOND)}s`;
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)}h`;
  return `${Math.floor(ms / DAY)}d`;
}

/** Age of the oldest quote time (RFC 3339), or "--" when no ticker has a quote. */
export function oldestSourceAge(quotedAt: (string | null)[], now: number): string {
  const times = quotedAt.map(toMillis).filter((t): t is number => t !== null);
  return times.length === 0 ? "--" : formatAge(now - Math.min(...times));
}
