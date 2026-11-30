import { describe, expect, it } from "vitest";
import { formatAge, oldestSourceAge } from "./age";

describe("formatAge", () => {
  it("clamps negative and zero to 0s", () => {
    expect(formatAge(-5)).toBe("0s");
    expect(formatAge(0)).toBe("0s");
  });

  it("steps from seconds to minutes, hours and days", () => {
    expect(formatAge(59_999)).toBe("59s");
    expect(formatAge(60_000)).toBe("1m");
    expect(formatAge(3_600_000)).toBe("1h");
    expect(formatAge(86_400_000)).toBe("1d");
    expect(formatAge(172_800_000)).toBe("2d");
  });
});

describe("oldestSourceAge", () => {
  const now = Date.parse("2026-11-16T15:10:00.000Z");

  it("is -- for an empty list or only nulls", () => {
    expect(oldestSourceAge([], now)).toBe("--");
    expect(oldestSourceAge([null, null], now)).toBe("--");
  });

  it("is the age of the oldest time, ignoring nulls", () => {
    const times = ["2026-11-16T15:09:58.000Z", null, "2026-11-16T15:05:00.000Z"];
    expect(oldestSourceAge(times, now)).toBe("5m");
  });

  it("is 0s for a time at or after now", () => {
    expect(oldestSourceAge(["2026-11-16T15:10:00.000Z"], now)).toBe("0s");
  });
});
