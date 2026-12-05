import { describe, expect, it } from "vitest";
import { squarify, tileColor } from "./treemap";

const ITEMS = [
  { key: "A", weight: 6 },
  { key: "B", weight: 6 },
  { key: "C", weight: 4 },
  { key: "D", weight: 3 },
  { key: "E", weight: 2 },
  { key: "F", weight: 2 },
  { key: "G", weight: 1 },
];

describe("squarify", () => {
  it("covers the whole box", () => {
    const area = squarify(ITEMS, 600, 400).reduce((sum, r) => sum + r.w * r.h, 0);
    expect(Math.abs(area - 600 * 400)).toBeLessThan(1e-6);
  });

  it("sizes each rectangle by its weight", () => {
    const rects = squarify(ITEMS, 600, 400);
    const total = ITEMS.reduce((s, i) => s + i.weight, 0);
    for (const item of ITEMS) {
      const r = rects.find((x) => x.key === item.key)!;
      expect(r.w * r.h).toBeCloseTo((item.weight / total) * 600 * 400, 6);
    }
  });

  it("lets one item fill the box", () => {
    expect(squarify([{ key: "A", weight: 5 }], 300, 200)).toEqual([{ key: "A", x: 0, y: 0, w: 300, h: 200 }]);
  });

  it("keeps every rectangle inside the box", () => {
    for (const r of squarify(ITEMS, 500, 300)) {
      expect(r.x).toBeGreaterThanOrEqual(-1e-9);
      expect(r.y).toBeGreaterThanOrEqual(-1e-9);
      expect(r.x + r.w).toBeLessThanOrEqual(500 + 1e-9);
      expect(r.y + r.h).toBeLessThanOrEqual(300 + 1e-9);
    }
  });

  it("lays out the largest weight first", () => {
    expect(squarify([{ key: "small", weight: 1 }, { key: "big", weight: 9 }], 100, 100)[0].key).toBe("big");
  });

  it("returns nothing for no items or an empty box", () => {
    expect(squarify([], 100, 100)).toEqual([]);
    expect(squarify(ITEMS, 0, 100)).toEqual([]);
  });
});

describe("tileColor", () => {
  it("is green at zero and red just below", () => {
    expect(tileColor(0)).toMatch(/^rgba\(63, 185, 80, /);
    expect(tileColor(-0.1)).toMatch(/^rgba\(248, 81, 73, /);
  });

  it("scales alpha with the size of the move and clamps at 10%", () => {
    expect(tileColor(0)).toBe("rgba(63, 185, 80, 0.25)");
    expect(tileColor(10)).toBe("rgba(63, 185, 80, 0.9)");
    expect(tileColor(-50)).toBe("rgba(248, 81, 73, 0.9)");
  });
});
