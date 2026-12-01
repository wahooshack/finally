import type { MarketMode } from "./types";

const TEXT: Record<MarketMode, string> = {
  simulator:
    "Backend restarted. Simulator prices were reset and charts cleared. Cash, holdings, trades and earlier history are kept.",
  massive:
    "Backend restarted. Quotes and charts were cleared and will refill. Cash, holdings, trades and earlier history are kept.",
};

/** A restart is a session id that differs from the applied one; the first id of the page is not. */
export function decideRestart(applied: string | null, incoming: string): boolean {
  return applied !== null && applied !== incoming;
}

/** The strip text for the new session's market mode. */
export function restartText(mode: MarketMode): string {
  return TEXT[mode];
}
