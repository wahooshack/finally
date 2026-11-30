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

/** Source time in local 24-hour time: HH:MM:SS today, MM-DD HH:MM on another day, placeholders without a quote. */
export function formatSourceTime(quotedAt: string | null, now: Date): string {
  const millis = toMillis(quotedAt);
  if (millis === null) return "--:--:--";
  const at = new Date(millis);
  const hm = `${two(at.getHours())}:${two(at.getMinutes())}`;
  if (at.toDateString() === now.toDateString()) return `${hm}:${two(at.getSeconds())}`;
  return `${two(at.getMonth() + 1)}-${two(at.getDate())} ${hm}`;
}
