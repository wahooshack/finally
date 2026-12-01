"use client";

import { useCallback, useSyncExternalStore } from "react";
import { CHART_TEXT, chartState, type ChartState } from "../lib/chart-view";
import { quotesStore, useStore } from "../lib/market-store";
import { pointsOf, subscribeSeries } from "../lib/series";
import { watchlistStore } from "../lib/watchlist-sync";
import { ChartHeader } from "./ChartHeader";
import { Panel } from "./Panel";
import { PriceChart } from "./PriceChart";
import { RestartStrip } from "./RestartStrip";

/** The chart state of a ticker; React re-renders only when the state value itself changes. */
function useChartState(ticker: string | null): ChartState {
  const subscribe = useCallback(
    (listener: () => void) => {
      const offQuotes = quotesStore.subscribe(listener);
      const offSeries = ticker === null ? () => {} : subscribeSeries(ticker, listener);
      return () => {
        offQuotes();
        offSeries();
      };
    },
    [ticker],
  );
  const read = () =>
    ticker === null
      ? chartState(null, false, 0)
      : chartState(ticker, quotesStore.get()[ticker]?.price != null, pointsOf(ticker).length);
  return useSyncExternalStore(subscribe, read, read);
}

/** Centred Label text over the canvas for the three states that draw no line. */
function ChartStateText({ ticker }: { ticker: string | null }) {
  const state = useChartState(ticker);
  return (
    <div
      data-testid="chart-state"
      data-state={state}
      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center text-xs text-muted"
    >
      {state === "ready" ? null : CHART_TEXT[state]}
    </div>
  );
}

/** The Chart panel: restart strip region (02-11), header and the canvas area of the selected ticker. */
export function ChartPanel() {
  const selected = useStore(watchlistStore, (s) => s.selected);
  return (
    <Panel title="Chart" id="chart" className="col-span-2">
      <RestartStrip />
      <ChartHeader ticker={selected} />
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <PriceChart ticker={selected} />
        <ChartStateText ticker={selected} />
      </div>
    </Panel>
  );
}
