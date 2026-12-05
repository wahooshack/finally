import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Holding, QuoteStatus } from "./types";
import {
  aggregateStatus,
  headerCash,
  headerTotal,
  stableSum,
  valuePortfolio,
  type QuoteInput,
} from "./valuation";

interface Case {
  name: string;
  cash: number;
  positions: Holding[];
  quotes: Record<string, { price: number; status: QuoteStatus }>;
  expected: {
    valuation_status: QuoteStatus;
    total_value: number | null;
    profit: number | null;
    positions: {
      ticker: string;
      current_price: number | null;
      market_value: number | null;
      unrealized_pnl: number | null;
      pnl_percent: number | null;
    }[];
  };
}

const cases: Case[] = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../../backend/tests/portfolio/valuation_cases.json", import.meta.url)),
    "utf8",
  ),
);

const TOLERANCE = 1e-8;

function expectClose(actual: number | null, expected: number | null) {
  if (expected === null) expect(actual).toBeNull();
  else expect(Math.abs((actual as number) - expected)).toBeLessThanOrEqual(TOLERANCE);
}

describe("valuePortfolio against the shared case table", () => {
  it.each(cases)("$name", (c) => {
    const quoteOf = (ticker: string): QuoteInput | undefined => c.quotes[ticker];
    const sorted = [...c.positions].sort((a, b) => (a.ticker < b.ticker ? -1 : 1));
    const result = valuePortfolio(c.cash, sorted, quoteOf);

    expect(result.status).toBe(c.expected.valuation_status);
    expectClose(result.total, c.expected.total_value);
    expectClose(result.profit, c.expected.profit);
    expect(result.rows).toHaveLength(c.expected.positions.length);
    c.expected.positions.forEach((want, i) => {
      const row = result.rows[i];
      expectClose(row.price, want.current_price);
      expectClose(row.marketValue, want.market_value);
      expectClose(row.pnl, want.unrealized_pnl);
      expectClose(row.pnlPercent, want.pnl_percent);
    });
  });
});

describe("aggregateStatus", () => {
  it("is fresh for no holdings", () => expect(aggregateStatus([])).toBe("fresh"));
  it("ranks unavailable over stale over fresh", () => {
    expect(aggregateStatus(["fresh", "stale"])).toBe("stale");
    expect(aggregateStatus(["stale", "unavailable", "fresh"])).toBe("unavailable");
    expect(aggregateStatus(["fresh", "fresh"])).toBe("fresh");
  });
});

describe("stableSum", () => {
  it("keeps the small term between two large ones", () => {
    expect(stableSum([1e16, 1, -1e16])).toBe(1);
  });
  it("is zero for nothing", () => expect(stableSum([])).toBe(0));
});

describe("header text", () => {
  const holding: Holding = { ticker: "AAPL", quantity: 2, avg_cost: 100 };
  const fresh = () => ({ price: 110, status: "fresh" as const });

  it("blanks both values before the portfolio loads", () => {
    const hidden = "not available yet";
    expect(headerTotal(null, null, fresh)).toEqual({ text: "--", hidden });
    expect(headerCash(null)).toEqual({ text: "--", hidden });
  });

  it("shows cash and total when every holding is fresh", () => {
    expect(headerCash(9800)).toEqual({ text: "$9,800.00", hidden: "" });
    expect(headerTotal(9800, [holding], fresh)).toEqual({ text: "$10,020.00", hidden: "" });
    expect(headerTotal(10000, [], () => undefined)).toEqual({ text: "$10,000.00", hidden: "" });
  });

  it.each(["stale", "unavailable"] as const)("blanks the total for a %s holding", (status) => {
    const blank = { text: "--", hidden: "not available, a holding has no fresh quote" };
    expect(headerTotal(9800, [holding], () => ({ price: 110, status }))).toEqual(blank);
  });

  it("blanks the total for a holding without any quote", () => {
    expect(headerTotal(9800, [holding], () => undefined).text).toBe("--");
  });
});
