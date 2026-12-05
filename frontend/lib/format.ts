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

function usdFormats(signDisplay: "negative" | "exceptZero"): [Intl.NumberFormat, Intl.NumberFormat] {
  const make = (digits: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      signDisplay,
    });
  return [make(2), make(0)];
}

const plainUsd = usdFormats("negative");
const signedUsd = usdFormats("exceptZero");
const pnlFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "exceptZero",
});
const quantityFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 8 });

/** Cents are dropped from $1,000,000 up, judged on the value rounded to cents. */
function usdIndex(value: number): 0 | 1 {
  return Math.round(Math.abs(value) * 100) / 100 >= 1_000_000 ? 1 : 0;
}

/** US dollars: `$10,000.00`, `-$12.34`, no cents from $1,000,000. */
export function formatUsd(value: number): string {
  return plainUsd[usdIndex(value)].format(value);
}

/** US dollars with `+` for a positive rounded value and no sign for a rounded zero. */
export function formatSignedUsd(value: number): string {
  return signedUsd[usdIndex(value)].format(value);
}

/** Profit and loss without a currency symbol: `+12.34`, `-1,234.56`, `0.00`. */
export function formatPnl(value: number): string {
  return pnlFormat.format(value);
}

/** Share quantity with up to 8 decimals; a positive value below 1e-8 reads `<0.00000001`. */
export function formatQuantity(value: number): string {
  if (value > 0 && value < 1e-8) return "<0.00000001";
  return quantityFormat.format(value);
}
