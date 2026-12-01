/** Placeholder so the RED commit compiles; replaced in the GREEN commit. */
export function normalizeTicker(raw: string): string {
  return raw;
}

export function tickerError(ticker: string): string | null {
  return ticker === "" ? null : null;
}
