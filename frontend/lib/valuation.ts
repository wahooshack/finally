import { formatUsd } from "./format";
import type { Holding, QuoteStatus } from "./types";

export const INITIAL_BALANCE = 10000;

const SEVERITY: Record<QuoteStatus, number> = { fresh: 0, stale: 1, unavailable: 2 };
const NOT_LOADED = "not available yet";
const NOT_FRESH = "not available, a holding has no fresh quote";

export interface QuoteInput {
  price: number | null;
  status: QuoteStatus;
}

export interface RowValues {
  price: number | null;
  marketValue: number | null;
  pnl: number | null;
  pnlPercent: number | null;
}

/** One holding from its quote: indicative values from the last price (even stale), all null without one. */
export function rowValues(holding: Holding, quote: QuoteInput | undefined): RowValues {
  const price = quote?.price ?? null;
  if (price === null) return { price: null, marketValue: null, pnl: null, pnlPercent: null };
  const marketValue = holding.quantity * price;
  return {
    price,
    marketValue,
    pnl: marketValue - holding.quantity * holding.avg_cost,
    pnlPercent: ((price - holding.avg_cost) / holding.avg_cost) * 100,
  };
}

/** The worst status wins; no holdings is fresh. */
export function aggregateStatus(statuses: QuoteStatus[]): QuoteStatus {
  return statuses.reduce<QuoteStatus>((worst, s) => (SEVERITY[s] > SEVERITY[worst] ? s : worst), "fresh");
}

/** Neumaier compensated sum, the browser counterpart of the backend's math.fsum. */
export function stableSum(values: number[]): number {
  let sum = 0;
  let compensation = 0;
  for (const value of values) {
    const next = sum + value;
    compensation += Math.abs(sum) >= Math.abs(value) ? sum - next + value : value - next + sum;
    sum = next;
  }
  return sum + compensation;
}

/** Cash plus holdings against one quote lookup; total and profit stay null unless every holding is fresh. */
export function valuePortfolio(
  cash: number,
  holdings: Holding[],
  quoteOf: (ticker: string) => QuoteInput | undefined,
): { status: QuoteStatus; total: number | null; profit: number | null; rows: RowValues[] } {
  const rows = holdings.map((holding) => rowValues(holding, quoteOf(holding.ticker)));
  const status = aggregateStatus(holdings.map((holding) => quoteOf(holding.ticker)?.status ?? "unavailable"));
  if (status !== "fresh") return { status, total: null, profit: null, rows };
  const total = cash + stableSum(rows.map((row) => row.marketValue as number));
  return { status, total, profit: total - INITIAL_BALANCE, rows };
}

/** Header Total: the amount only when every holding is fresh, else `--` with the spoken reason. */
export function headerTotal(
  cash: number | null,
  holdings: Holding[] | null,
  quoteOf: (ticker: string) => QuoteInput | undefined,
): { text: string; hidden: string } {
  if (cash === null || holdings === null) return { text: "--", hidden: NOT_LOADED };
  const { total } = valuePortfolio(cash, holdings, quoteOf);
  return total === null ? { text: "--", hidden: NOT_FRESH } : { text: formatUsd(total), hidden: "" };
}

/** Header Cash: the balance once a portfolio response is applied. */
export function headerCash(cash: number | null): { text: string; hidden: string } {
  return cash === null ? { text: "--", hidden: NOT_LOADED } : { text: formatUsd(cash), hidden: "" };
}
