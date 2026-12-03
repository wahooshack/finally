import { describe, expect, it } from "vitest";
import {
  formatChange,
  formatPnl,
  formatPrice,
  formatQuantity,
  formatSignedUsd,
  formatSourceTime,
  formatUsd,
} from "./format";

describe("formatUsd", () => {
  it.each([
    [10000, "$10,000.00"],
    [-12.34, "-$12.34"],
    [0, "$0.00"],
    [999999.99, "$999,999.99"],
    [999999.995, "$1,000,000"],
    [1234567, "$1,234,567"],
    [-1234567.4, "-$1,234,567"],
  ])("formats %s as %s", (value, text) => {
    expect(formatUsd(value)).toBe(text);
  });
});

describe("formatSignedUsd", () => {
  it.each([
    [12.34, "+$12.34"],
    [-12.34, "-$12.34"],
    [0.004, "$0.00"],
    [-0.004, "$0.00"],
    [0, "$0.00"],
    [1234567, "+$1,234,567"],
  ])("formats %s as %s", (value, text) => {
    expect(formatSignedUsd(value)).toBe(text);
  });
});

describe("formatPnl", () => {
  it.each([
    [12.34, "+12.34"],
    [-1234.56, "-1,234.56"],
    [-0.004, "0.00"],
    [0.004, "0.00"],
    [0, "0.00"],
  ])("formats %s as %s", (value, text) => {
    expect(formatPnl(value)).toBe(text);
  });
});

describe("formatQuantity", () => {
  it.each([
    [1, "1"],
    [12.5, "12.5"],
    [0.123456789, "0.12345679"],
    [0.1 + 0.2, "0.3"],
    [1234.5, "1,234.5"],
    [1e-9, "<0.00000001"],
    [1e-8, "0.00000001"],
  ])("formats %s as %s", (value, text) => {
    expect(formatQuantity(value)).toBe(text);
  });

  it("does not alter the number it is given", () => {
    const value = 0.30000000000000004;
    formatQuantity(value);
    expect(value).toBe(0.30000000000000004);
  });
});

describe("formatChange", () => {
  it.each([
    [null, "--"],
    [1.234, "+1.23%"],
    [-0.449, "-0.45%"],
    [0, "0.00%"],
    [0.004, "0.00%"],
    [-0.004, "0.00%"],
    [99.994, "+99.99%"],
    [99.996, "+100.0%"],
    [123.46, "+123.5%"],
    [-100, "-100.0%"],
    [999.94, "+999.9%"],
    [999.96, "+1000%"],
    [1234.4, "+1234%"],
    [99999, "+99999%"],
    [-99.996, "-100.0%"],
  ])("formats %s as %s", (value, text) => {
    expect(formatChange(value)).toBe(text);
  });

  it("never exceeds 7 characters and uses an ASCII minus", () => {
    for (const value of [-99999, -1234.4, -999.96, -99.996, -0.01, 99999]) {
      const text = formatChange(value);
      expect(text.length).toBeLessThanOrEqual(7);
      if (value < 0) expect(text.charCodeAt(0)).toBe(0x2d);
    }
  });
});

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
