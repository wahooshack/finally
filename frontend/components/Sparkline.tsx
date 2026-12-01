"use client";

import {
  ColorType,
  createChart,
  CrosshairMode,
  LineSeries,
  type LineData,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef } from "react";
import { chartTheme } from "../lib/chart-theme";
import { statusOf } from "../lib/live-quote";
import { clockStore, quotesStore } from "../lib/market-store";
import { pointsOf, subscribeSeries, type Point } from "../lib/series";

const WIDTH = 72;
const HEIGHT = 40;

const toData = (point: Point): LineData<UTCTimestamp> => ({ time: point.time as UTCTimestamp, value: point.value });

/**
 * The 72 x 40 price line of one row, filled from the ticker's buffer since page load.
 * Created in an effect and removed in its cleanup, so StrictMode's double mount is symmetric.
 */
export function Sparkline({ ticker }: { ticker: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current!;
    const theme = chartTheme();
    const chart = createChart(el, {
      width: WIDTH,
      height: HEIGHT,
      autoSize: false,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, attributionLogo: false },
      leftPriceScale: { visible: false },
      rightPriceScale: { visible: false },
      timeScale: { visible: false, minBarSpacing: 0.05 },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      crosshair: { mode: CrosshairMode.Hidden },
      handleScroll: false,
      handleScale: false,
    });
    const series = chart.addSeries(LineSeries, {
      color: theme.primary,
      lineWidth: 1,
      lastValueVisible: false,
      priceLineVisible: false,
    });

    let drawn = 0;
    const redraw = (points: ReturnType<typeof pointsOf>) => {
      series.setData(points.map(toData));
      drawn = points.length;
      chart.timeScale().fitContent();
    };
    const showCount = () => (el.dataset.pointCount = String(pointsOf(ticker).length));

    const offSeries = subscribeSeries(ticker, (change) => {
      showCount();
      if (change.kind === "reset") return redraw([]);
      const points = pointsOf(ticker);
      if (points.length < 2) return;
      if (drawn === 0 || change.trimmed) return redraw(points);
      series.update(toData(change.point));
      chart.timeScale().fitContent();
    });

    let fresh: boolean | null = null;
    const showStatus = () => {
      const status = statusOf(ticker);
      if (el.dataset.status !== status) el.dataset.status = status;
      if (fresh === (status === "fresh")) return;
      fresh = status === "fresh";
      series.applyOptions({ color: fresh ? theme.primary : theme.muted });
    };
    const offQuotes = quotesStore.subscribe(showStatus);
    const offClock = clockStore.subscribe(showStatus);

    showCount();
    showStatus();
    if (pointsOf(ticker).length >= 2) redraw(pointsOf(ticker));

    return () => {
      offSeries();
      offQuotes();
      offClock();
      chart.remove();
    };
  }, [ticker]);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-testid={`row-sparkline-${ticker}`}
      className="pointer-events-none h-10 w-18 shrink-0"
    />
  );
}
