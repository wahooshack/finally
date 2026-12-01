"use client";

import { useEffect, useRef } from "react";
import { flashDirection } from "../lib/flash";
import { formatChange, formatPrice } from "../lib/format";
import { statusOf } from "../lib/live-quote";
import { quotesStore } from "../lib/market-store";

const FLASH_MS = 500;

/** Restart the CSS fade: snap to the tint, force a reflow, then let the transition run. */
function restartFlash(el: HTMLElement, direction: "up" | "down") {
  el.dataset.flash = direction;
  el.classList.add("snap");
  void el.offsetWidth;
  el.classList.remove("snap");
}

/** Write the price text and flash straight to the DOM; the 2 Hz stream never touches React state. */
export function usePriceCell(ticker: string) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current!;
    let previous: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const update = () => {
      const next = quotesStore.get()[ticker]?.price ?? null;
      const text = next === null ? "Waiting" : formatPrice(next);
      if (el.textContent !== text) el.textContent = text;
      const direction = flashDirection(previous, next, statusOf(ticker));
      previous = next;
      if (!direction) return;
      restartFlash(el, direction);
      clearTimeout(timer);
      timer = setTimeout(() => delete el.dataset.flash, FLASH_MS);
    };

    update();
    const off = quotesStore.subscribe(update);
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [ticker]);
  return ref;
}

/** Write the price text straight to the DOM without a flash; `data-waiting` marks the no-price text. */
export function usePriceText(ticker: string) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current!;

    const update = () => {
      const price = quotesStore.get()[ticker]?.price ?? null;
      const text = price === null ? "Waiting" : formatPrice(price);
      const waiting = String(price === null);
      if (el.textContent !== text) el.textContent = text;
      if (el.dataset.waiting !== waiting) el.dataset.waiting = waiting;
    };

    update();
    return quotesStore.subscribe(update);
  }, [ticker]);
  return ref;
}

/** Write the backend session change (text, title, sign) straight to the DOM, never to React state. */
export function useChangeCell(ticker: string) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current!;

    const update = () => {
      const q = quotesStore.get()[ticker];
      const text = formatChange(q?.session_change_percent ?? null);
      const sign = text.startsWith("+") ? "up" : /^-\d/.test(text) ? "down" : "flat";
      const baseline = q?.session_baseline ?? null;
      const title =
        baseline === null
          ? "No session baseline yet"
          : `Change since the backend session began (baseline ${formatPrice(baseline)})`;
      if (el.textContent !== text) el.textContent = text;
      if (el.dataset.sign !== sign) el.dataset.sign = sign;
      if (el.title !== title) el.title = title;
    };

    update();
    return quotesStore.subscribe(update);
  }, [ticker]);
  return ref;
}
