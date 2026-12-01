import { beforeEach, describe, expect, it } from "vitest";
import {
  appendPoint,
  clearSeries,
  keepBuffer,
  MAX_POINTS,
  pointsOf,
  pruneSeries,
  pushFrame,
  subscribeSeries,
  type Point,
  type SeriesChange,
} from "./series";
import type { QuoteFrame } from "./types";

function entry(ticker: string, price: number | null, timestamp: number | null): QuoteFrame[string] {
  return {
    ticker,
    price,
    timestamp,
    quoted_at: null,
    fetched_at: null,
    status: "fresh",
    session_id: "s",
    session_baseline: null,
    session_change_percent: null,
    previous_price: null,
    change: null,
    change_percent: null,
    direction: null,
  };
}

function frame(...entries: QuoteFrame[string][]): QuoteFrame {
  return Object.fromEntries(entries.map((e) => [e.ticker, e]));
}

function listen(ticker: string): SeriesChange[] {
  const seen: SeriesChange[] = [];
  subscribeSeries(ticker, (change) => seen.push(change));
  return seen;
}

describe("appendPoint", () => {
  it("appends to an empty list", () => {
    const result = appendPoint([], { time: 10, value: 1 });
    expect(result.action).toBe("append");
    expect(result.points).toEqual([{ time: 10, value: 1 }]);
  });

  it("appends a later time", () => {
    const result = appendPoint([{ time: 10, value: 1 }], { time: 11, value: 2 });
    expect(result.action).toBe("append");
    expect(result.points.map((p) => p.time)).toEqual([10, 11]);
  });

  it("replaces the last value on an equal time", () => {
    const result = appendPoint([{ time: 10, value: 1 }], { time: 10, value: 2 });
    expect(result.action).toBe("replace");
    expect(result.points).toEqual([{ time: 10, value: 2 }]);
  });

  it("drops an older time and returns the same points", () => {
    const points: Point[] = [{ time: 10, value: 1 }];
    const result = appendPoint(points, { time: 9, value: 2 });
    expect(result.action).toBe("drop");
    expect(result.points).toBe(points);
  });

  it("drops the oldest point at the 1,001st and reports trimmed", () => {
    const full = Array.from({ length: MAX_POINTS }, (_, i) => ({ time: i, value: i }));
    const result = appendPoint(full, { time: MAX_POINTS, value: 0 });
    expect(result.trimmed).toBe(true);
    expect(result.points).toHaveLength(MAX_POINTS);
    expect(result.points[0].time).toBe(1);
  });

  it("does not report trimmed below the cap", () => {
    expect(appendPoint([{ time: 1, value: 1 }], { time: 2, value: 1 }).trimmed).toBe(false);
  });
});

describe("pushFrame", () => {
  beforeEach(() => clearSeries());

  it("makes a point of the whole second and the price", () => {
    pushFrame(frame(entry("AAPL", 190.5, 100.9)));
    expect(pointsOf("AAPL")).toEqual([{ time: 100, value: 190.5 }]);
  });

  it("adds nothing for a null price or a null timestamp", () => {
    pushFrame(frame(entry("AAPL", null, 100), entry("MSFT", 1, null)));
    expect(pointsOf("AAPL")).toEqual([]);
    expect(pointsOf("MSFT")).toEqual([]);
  });

  it("notifies the ticker's listener once per accepted point", () => {
    const seen = listen("AAPL");
    pushFrame(frame(entry("AAPL", 1, 100)));
    pushFrame(frame(entry("AAPL", 2, 101)));
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual({ kind: "update", point: { time: 101, value: 2 }, trimmed: false });
  });

  it("notifies only the listener of the ticker in the frame", () => {
    const other = listen("MSFT");
    pushFrame(frame(entry("AAPL", 1, 100)));
    expect(other).toHaveLength(0);
  });

  it("notifies nobody for a dropped point", () => {
    pushFrame(frame(entry("AAPL", 1, 100)));
    const seen = listen("AAPL");
    pushFrame(frame(entry("AAPL", 2, 99)));
    expect(seen).toHaveLength(0);
    expect(pointsOf("AAPL")).toEqual([{ time: 100, value: 1 }]);
  });

  it("notifies for a new value in the same second and replaces", () => {
    pushFrame(frame(entry("AAPL", 1, 100)));
    const seen = listen("AAPL");
    pushFrame(frame(entry("AAPL", 2, 100.4)));
    expect(seen).toHaveLength(1);
    expect(pointsOf("AAPL")).toEqual([{ time: 100, value: 2 }]);
  });

  it("notifies nobody for an unchanged quote in the same second with the same value", () => {
    pushFrame(frame(entry("AAPL", 1, 100)));
    const seen = listen("AAPL");
    pushFrame(frame(entry("AAPL", 1, 100.9)));
    expect(seen).toHaveLength(0);
  });

  it("keeps the buffer at 1,000 points and reports trimmed on the one that overflows", () => {
    for (let i = 0; i < MAX_POINTS; i++) pushFrame(frame(entry("AAPL", i, i)));
    const seen = listen("AAPL");
    pushFrame(frame(entry("AAPL", 5, MAX_POINTS)));
    expect(pointsOf("AAPL")).toHaveLength(MAX_POINTS);
    expect(seen[0]).toMatchObject({ kind: "update", trimmed: true });
  });
});

describe("pruneSeries and clearSeries", () => {
  beforeEach(() => clearSeries());

  it("prune empties discarded tickers and notifies reset to their listeners only", () => {
    pushFrame(frame(entry("AAPL", 1, 100), entry("MSFT", 1, 100)));
    const aapl = listen("AAPL");
    const msft = listen("MSFT");
    pruneSeries((ticker) => ticker === "MSFT");
    expect(pointsOf("AAPL")).toEqual([]);
    expect(pointsOf("MSFT")).toHaveLength(1);
    expect(aapl).toEqual([{ kind: "reset" }]);
    expect(msft).toEqual([]);
  });

  it("clear empties every buffer and notifies every ticker that had one", () => {
    pushFrame(frame(entry("AAPL", 1, 100), entry("MSFT", 1, 100)));
    const aapl = listen("AAPL");
    const msft = listen("MSFT");
    const idle = listen("TSLA");
    clearSeries();
    expect(pointsOf("AAPL")).toEqual([]);
    expect(pointsOf("MSFT")).toEqual([]);
    expect(aapl).toEqual([{ kind: "reset" }]);
    expect(msft).toEqual([{ kind: "reset" }]);
    expect(idle).toEqual([]);
  });

  it("a ticker that comes back starts empty", () => {
    pushFrame(frame(entry("AAPL", 1, 100)));
    pruneSeries(() => false);
    pushFrame(frame(entry("AAPL", 2, 200)));
    expect(pointsOf("AAPL")).toEqual([{ time: 200, value: 2 }]);
  });

  it("stops notifying after unsubscribe", () => {
    const seen: SeriesChange[] = [];
    const off = subscribeSeries("AAPL", (change) => seen.push(change));
    off();
    pushFrame(frame(entry("AAPL", 1, 100)));
    expect(seen).toEqual([]);
  });
});

describe("keepBuffer", () => {
  const none = new Set<string>();

  it("keeps a watched ticker", () => {
    expect(keepBuffer("AAPL", new Set(["AAPL"]), none)).toBe(true);
  });

  it("keeps a held ticker that is not watched", () => {
    expect(keepBuffer("AAPL", none, new Set(["AAPL"]))).toBe(true);
  });

  it("keeps a ticker that is both watched and held", () => {
    expect(keepBuffer("AAPL", new Set(["AAPL"]), new Set(["AAPL"]))).toBe(true);
  });

  it("discards a ticker that is neither", () => {
    expect(keepBuffer("AAPL", new Set(["MSFT"]), new Set(["TSLA"]))).toBe(false);
  });

  it("discards a ticker with an empty held set when it is not watched", () => {
    expect(keepBuffer("AAPL", new Set(["MSFT"]), none)).toBe(false);
  });
});
