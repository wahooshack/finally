import { describe, expect, it } from "vitest";
import { effectiveStatus, toMillis } from "./quote-status";

const NOW = toMillis("2026-11-16T15:10:00.000Z")!;

describe("toMillis", () => {
  it("keeps null as null", () => {
    expect(toMillis(null)).toBeNull();
  });

  it("converts an RFC 3339 string to epoch milliseconds", () => {
    expect(toMillis("2026-11-16T15:00:00.250Z")).toBe(1794841200250);
  });
});

describe("effectiveStatus", () => {
  it("returns a server stale status as is", () => {
    expect(effectiveStatus("stale", NOW, NOW, NOW)).toBe("stale");
  });

  it("returns a server unavailable status as is", () => {
    expect(effectiveStatus("unavailable", null, null, NOW)).toBe("unavailable");
  });

  it("keeps a fresh quote fresh at exactly 60000 ms of fetch age", () => {
    expect(effectiveStatus("fresh", NOW, NOW - 60000, NOW)).toBe("fresh");
  });

  it("turns a fresh quote stale at 60001 ms of fetch age", () => {
    expect(effectiveStatus("fresh", NOW, NOW - 60001, NOW)).toBe("stale");
  });

  it("applies the limit to contract strings parsed by toMillis", () => {
    const quotedAt = toMillis("2026-11-16T15:09:00.000Z");
    expect(effectiveStatus("fresh", quotedAt, toMillis("2026-11-16T15:09:00.000Z"), NOW)).toBe("fresh");
    expect(effectiveStatus("fresh", quotedAt, toMillis("2026-11-16T15:08:59.999Z"), NOW)).toBe("stale");
  });

  it("keeps a fresh quote fresh at exactly 24 h of source age", () => {
    expect(effectiveStatus("fresh", NOW - 86_400_000, NOW, NOW)).toBe("fresh");
  });

  it("turns a fresh quote stale at 24 h and 1 ms of source age", () => {
    expect(effectiveStatus("fresh", NOW - 86_400_001, NOW, NOW)).toBe("stale");
  });

  it("counts a receipt time ahead of the browser clock as age zero", () => {
    expect(effectiveStatus("fresh", NOW, NOW + 5000, NOW)).toBe("fresh");
  });

  it("never upgrades: a fresh status without times stays fresh", () => {
    expect(effectiveStatus("fresh", null, null, NOW)).toBe("fresh");
  });
});
