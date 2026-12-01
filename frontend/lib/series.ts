import type { QuoteFrame } from "./types";

export interface Point {
  time: number;
  value: number;
}

export const MAX_POINTS = 1000;

export type SeriesChange = { kind: "update"; point: Point; trimmed: boolean } | { kind: "reset" };

export function appendPoint(points: readonly Point[], _next: Point) {
  return { points: [...points], action: "drop" as "drop" | "replace" | "append", trimmed: false };
}

export function keepBuffer(_ticker: string, _watched: ReadonlySet<string>, _held: ReadonlySet<string>): boolean {
  return false;
}

export function pointsOf(_ticker: string): readonly Point[] {
  return [];
}

export function subscribeSeries(_ticker: string, _listener: (change: SeriesChange) => void): () => void {
  return () => {};
}

export function pushFrame(_frame: QuoteFrame): void {}

export function pruneSeries(_keep: (ticker: string) => boolean): void {}

export function clearSeries(): void {}
