const FORMAT = /^(?=.*[A-Z])[A-Z.]{1,10}$/;

/** The ticker as it is sent: surrounding space removed, upper case. */
export function normalizeTicker(raw: string): string {
  return raw.trim().toUpperCase();
}

/** The message for a ticker that must not be sent, or null when it may be. */
export function tickerError(ticker: string): string | null {
  if (ticker === "") return "Enter a ticker.";
  return FORMAT.test(ticker) ? null : "Tickers are 1 to 10 letters or dots.";
}
