/** Which ticker the chart shows. */
import { heldStore } from "./market-store";
import { pruneSeries } from "./series";
import { chartSwitchAnnouncement, resolveSelection } from "./watchlist-state";
import { isDisplayed, patch, watchlistStore } from "./watchlist-store";

/**
 * Re-resolve the selection after a holding change: selling the last share of an unlisted selected
 * ticker moves the chart at once, announced because no visible message says so.
 */
export function reconcileSelection() {
  const { tickers, selected } = watchlistStore.get();
  if (tickers === null) return;
  const next = resolveSelection(selected, tickers, heldStore.get());
  if (next === null || next === selected) return;
  patch(selected === null ? { selected: next } : { selected: next, announcement: chartSwitchAnnouncement(next) });
  pruneSeries(isDisplayed);
}

/** Make the ticker the one the chart shows. */
export function select(ticker: string) {
  patch({ selected: ticker });
}
