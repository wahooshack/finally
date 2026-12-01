import type { QuoteFrame } from "./types";

/** A chart point; `time` is whole Unix seconds of the quote's source time. */
export interface Point {
  time: number;
  value: number;
}

export const MAX_POINTS = 1000;

export type SeriesChange = { kind: "update"; point: Point; trimmed: boolean } | { kind: "reset" };

type Action = "drop" | "replace" | "append";

/**
 * What to do with a new point: drop one older than the last (the chart library throws on it),
 * replace the last one in the same second, or append. Nothing is mutated; an append past
 * MAX_POINTS drops the oldest point and reports it as `trimmed`.
 */
export function appendPoint(
  points: readonly Point[],
  next: Point,
): { points: Point[]; action: Action; trimmed: boolean } {
  const last = points.at(-1);
  if (last && next.time < last.time) return { points: points as Point[], action: "drop", trimmed: false };
  if (last && next.time === last.time) {
    return { points: [...points.slice(0, -1), next], action: "replace", trimmed: false };
  }
  const trimmed = points.length >= MAX_POINTS;
  return { points: [...points, next].slice(-MAX_POINTS), action: "append", trimmed };
}

/** A buffer is kept while its ticker is watched or held. */
export function keepBuffer(ticker: string, watched: ReadonlySet<string>, held: ReadonlySet<string>): boolean {
  return watched.has(ticker) || held.has(ticker);
}

const NONE: readonly Point[] = [];
const buffers = new Map<string, Point[]>();
const listeners = new Map<string, Set<(change: SeriesChange) => void>>();

function notify(ticker: string, change: SeriesChange) {
  listeners.get(ticker)?.forEach((listener) => listener(change));
}

/** The points received for a ticker since page load, oldest first. */
export function pointsOf(ticker: string): readonly Point[] {
  return buffers.get(ticker) ?? NONE;
}

/** Be told about every accepted point and every reset of one ticker's buffer. */
export function subscribeSeries(ticker: string, listener: (change: SeriesChange) => void): () => void {
  const set = listeners.get(ticker) ?? new Set();
  listeners.set(ticker, set);
  set.add(listener);
  return () => set.delete(listener);
}

/** Add the frame's prices to the buffers; the source time is the numeric `timestamp` alias. */
export function pushFrame(frame: QuoteFrame): void {
  for (const [ticker, quote] of Object.entries(frame)) {
    if (quote.price === null || quote.timestamp === null) continue;
    const point = { time: Math.floor(quote.timestamp), value: quote.price };
    const before = pointsOf(ticker);
    const result = appendPoint(before, point);
    if (result.action === "drop") continue;
    if (result.action === "replace" && before.at(-1)?.value === point.value) continue;
    buffers.set(ticker, result.points);
    notify(ticker, { kind: "update", point, trimmed: result.trimmed });
  }
}

/** Empty the buffers of every ticker `keep` rejects. */
export function pruneSeries(keep: (ticker: string) => boolean): void {
  for (const ticker of [...buffers.keys()]) {
    if (keep(ticker)) continue;
    buffers.delete(ticker);
    notify(ticker, { kind: "reset" });
  }
}

/** Empty every buffer, for a backend restart. */
export function clearSeries(): void {
  pruneSeries(() => false);
}
