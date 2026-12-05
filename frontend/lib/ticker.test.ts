import { describe, expect, it } from "vitest";
import { normalizeTicker, tickerError } from "./ticker";

const FORMAT = "Tickers are 1 to 10 letters or dots.";

describe("normalizeTicker", () => {
  it("trims and upper-cases", () => {
    expect(normalizeTicker("  brk.b ")).toBe("BRK.B");
  });

  it("turns whitespace only into the empty string", () => {
    expect(normalizeTicker("   ")).toBe("");
  });
});

describe("tickerError", () => {
  it("asks for a ticker when the input is empty", () => {
    expect(tickerError("")).toBe("Enter a ticker.");
  });

  it("rejects digits", () => {
    expect(tickerError("A1")).toBe(FORMAT);
  });

  it("rejects eleven letters", () => {
    expect(tickerError("ABCDEFGHIJK")).toBe(FORMAT);
  });

  it("rejects an inner space", () => {
    expect(tickerError("A B")).toBe(FORMAT);
  });

  it.each([".", "..", "...."])("rejects %j, which has no letter", (ticker) => {
    expect(tickerError(ticker)).toBe(FORMAT);
  });

  it("accepts a dotted ticker", () => {
    expect(tickerError("BRK.B")).toBeNull();
  });

  it("accepts ten letters", () => {
    expect(tickerError("ABCDEFGHIJ")).toBeNull();
  });
});
