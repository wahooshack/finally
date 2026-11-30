import { describe, expect, it } from "vitest";
import { formatPrice, formatSourceTime } from "./format";

describe("formatPrice", () => {
  it("pads to two decimals", () => {
    expect(formatPrice(190.5)).toBe("190.50");
  });

  it("groups thousands and rounds to two decimals", () => {
    expect(formatPrice(1234.567)).toBe("1,234.57");
  });

  it("rounds half away from zero", () => {
    expect(formatPrice(0.005)).toBe("0.01");
  });
});

describe("formatSourceTime", () => {
  const now = new Date(2026, 10, 16, 15, 30, 0);

  it("shows placeholders without a quote", () => {
    expect(formatSourceTime(null, now)).toBe("--:--:--");
  });

  it("shows HH:MM:SS in local 24-hour time for a quote from today", () => {
    const quoted = new Date(2026, 10, 16, 9, 5, 7).toISOString();
    expect(formatSourceTime(quoted, now)).toBe("09:05:07");
  });

  it("shows MM-DD HH:MM for a quote from another day", () => {
    const quoted = new Date(2026, 10, 13, 16, 0, 59).toISOString();
    expect(formatSourceTime(quoted, now)).toBe("11-13 16:00");
  });
});
