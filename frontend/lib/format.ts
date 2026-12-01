import { toMillis } from "./quote-status";

const priceFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const two = (n: number) => String(n).padStart(2, "0");

/** Price with two decimals and thousands separators, no currency symbol. */
export function formatPrice(price: number): string {
  return priceFormat.format(price);
}

/**
 * Session change in percentage points: two decimals below 100, one below 1000, none above, the range
 * taken from the rounded value so the text stays within 7 characters. Signed unless it rounds to zero.
 */
export function formatChange(percent: number | null): string {
  if (percent === null) return "--";
  const abs = Math.abs(percent);
  const decimals = Number(abs.toFixed(2)) < 100 ? 2 : Number(abs.toFixed(1)) < 1000 ? 1 : 0;
  const digits = abs.toFixed(decimals);
  if (Number(digits) === 0) return `${digits}%`;
  return `${percent < 0 ? "-" : "+"}${digits}%`;
}

/** Source time in local 24-hour time: HH:MM:SS today, MM-DD HH:MM on another day, placeholders without a quote. */
export function formatSourceTime(quotedAt: string | null, now: Date): string {
  const millis = toMillis(quotedAt);
  if (millis === null) return "--:--:--";
  const at = new Date(millis);
  const hm = `${two(at.getHours())}:${two(at.getMinutes())}`;
  if (at.toDateString() === now.toDateString()) return `${hm}:${two(at.getSeconds())}`;
  return `${two(at.getMonth() + 1)}-${two(at.getDate())} ${hm}`;
}
