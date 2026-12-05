import { describe, expect, it } from "vitest";
import { flashDirection } from "./flash";

describe("flashDirection", () => {
  it("does not flash on the first quote", () => {
    expect(flashDirection(null, 190.5, "fresh")).toBeNull();
  });

  it("does not flash on an unchanged price", () => {
    expect(flashDirection(190.5, 190.5, "fresh")).toBeNull();
  });

  it("flashes up on a higher price", () => {
    expect(flashDirection(190.5, 190.51, "fresh")).toBe("up");
  });

  it("flashes down on a lower price", () => {
    expect(flashDirection(190.5, 190.49, "fresh")).toBe("down");
  });

  it("flashes on a change smaller than the displayed cent", () => {
    expect(flashDirection(190.5, 190.5001, "fresh")).toBe("up");
  });

  it("does not flash on a stale quote", () => {
    expect(flashDirection(190.5, 191, "stale")).toBeNull();
  });

  it("does not flash on an unavailable quote", () => {
    expect(flashDirection(190.5, 191, "unavailable")).toBeNull();
  });

  it("does not flash when the price disappears", () => {
    expect(flashDirection(190.5, null, "fresh")).toBeNull();
  });
});
