import { describe, expect, it } from "vitest";
import { toSeries } from "./pnl-series";
import type { HistoryPoint } from "./types";

const BASE = Date.parse("2026-11-16T15:00:00.000Z");

function point(seconds: number, total: number | null, over: Partial<HistoryPoint> = {}): HistoryPoint {
  return {
    id: `p${seconds}-${total}`,
    recorded_at: new Date(BASE + seconds * 1000).toISOString(),
    session_id: "s1",
    market_mode: "simulator",
    state_version: 0,
    total_value: total,
    valuation_status: total === null ? "unavailable" : "fresh",
    ...over,
  };
}

const t = (seconds: number) => BASE / 1000 + seconds;

describe("toSeries", () => {
  it("turns all-null points into whitespace only, with no markers", () => {
    expect(toSeries([point(0, null), point(30, null)])).toEqual({
      data: [{ time: t(0) }, { time: t(30) }],
      markers: [],
    });
  });

  it("maps one point to one value", () => {
    expect(toSeries([point(0, 10000)])).toEqual({ data: [{ time: t(0), value: 10000 }], markers: [] });
  });

  it("inserts a gap and marks the first real point of a new session", () => {
    const series = toSeries([
      point(0, 10000),
      point(30, 10010),
      point(60, null, { session_id: "s2" }),
      point(90, 10020, { session_id: "s2" }),
    ]);
    expect(series.data).toEqual([
      { time: t(0), value: 10000 },
      { time: t(30), value: 10010 },
      { time: t(31) },
      { time: t(60) },
      { time: t(90), value: 10020 },
    ]);
    expect(series.markers).toEqual([{ time: t(90), text: "Simulator reset" }]);
  });

  it("treats a market mode change as a boundary", () => {
    const series = toSeries([point(0, 10000), point(30, 10001, { market_mode: "massive" })]);
    expect(series.data).toEqual([{ time: t(0), value: 10000 }, { time: t(1) }, { time: t(30), value: 10001 }]);
    expect(series.markers).toEqual([{ time: t(30), text: "Simulator reset" }]);
  });

  it("keeps the last of several points in the same second", () => {
    const series = toSeries([point(0, 10000), { ...point(0, 10005), recorded_at: new Date(BASE + 400).toISOString() }]);
    expect(series.data).toEqual([{ time: t(0), value: 10005 }]);
  });

  it("does not insert a gap that would collide with the next point", () => {
    const series = toSeries([point(0, 10000), point(1, 10002, { session_id: "s2" })]);
    const times = series.data.map((d) => d.time);
    expect(times).toEqual([t(0), t(1)]);
  });

  it("is strictly ascending", () => {
    const points = [point(0, 1), point(0, 2), point(1, null, { session_id: "x" }), point(2, 3), point(2, 4), point(5, 5)];
    const times = toSeries(points).data.map((d) => d.time);
    expect(times.every((time, i) => i === 0 || time > times[i - 1])).toBe(true);
  });
});
