import type { MarketMode } from "./types";

/** A restart is a session id that differs from the applied one; the first id of the page is not. */
export function decideRestart(applied: string | null, incoming: string): boolean {
  return false;
}

/** The strip text for the new session's market mode. */
export function restartText(mode: MarketMode): string {
  return mode;
}
