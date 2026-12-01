import { describe, expect, it } from "vitest";
import { axisTime, CHART_TEXT, chartState, FIT_POINTS } from "./chart-view";

/** Unix seconds of a local wall-clock time, so the expectations hold in every time zone. */
const local = (h: number, m: number, s: number) => new Date(2026, 10, 16, h, m, s).getTime() / 1000;

describe("chartState", () => {
  it("is empty without a selected ticker", () => {
    expect(chartState(null, false, 0)).toBe("empty");
  });

  it("is empty without a ticker even when a price and points are left over", () => {
    expect(chartState(null, true, 5)).toBe("empty");
  });

  it("is waiting while the selected ticker has no price", () => {
    expect(chartState("AAPL", false, 0)).toBe("waiting");
  });

  it("is waiting without a price even with leftover points", () => {
    expect(chartState("AAPL", false, 5)).toBe("waiting");
  });

  it("is collecting with a price and no point", () => {
    expect(chartState("AAPL", true, 0)).toBe("collecting");
  });

  it("is collecting with a price and one point", () => {
    expect(chartState("AAPL", true, 1)).toBe("collecting");
  });

  it("is ready with a price and two points", () => {
    expect(chartState("AAPL", true, 2)).toBe("ready");
  });
});

describe("CHART_TEXT", () => {
  it("holds the three Copywriting Contract texts", () => {
    expect(CHART_TEXT).toEqual({
      empty: "Add a ticker to see its chart",
      waiting: "Waiting for the first quote",
      collecting: "Collecting prices since page load",
    });
  });
});

describe("axisTime", () => {
  it("formats local 24-hour time with two digits per part", () => {
    expect(axisTime(local(9, 5, 7))).toBe("09:05:07");
  });

  it("shows midnight and the last second of the day", () => {
    expect(axisTime(local(0, 0, 0))).toBe("00:00:00");
    expect(axisTime(local(23, 59, 59))).toBe("23:59:59");
  });

  it("does not shift the timestamp: one second later reads one second later", () => {
    expect(axisTime(local(12, 30, 0) + 1)).toBe("12:30:01");
  });
});

describe("FIT_POINTS", () => {
  it("is 60", () => {
    expect(FIT_POINTS).toBe(60);
  });
});
