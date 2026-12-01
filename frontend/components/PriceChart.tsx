"use client";

import {
  AreaSeries,
  ColorType,
  createChart,
  type AreaData,
  type IChartApi,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef } from "react";
import { chartTheme } from "../lib/chart-theme";
import { axisTime, FIT_POINTS } from "../lib/chart-view";
import { statusOf } from "../lib/live-quote";
import { clockStore, quotesStore } from "../lib/market-store";
import { pointsOf, subscribeSeries, type Point } from "../lib/series";

const timeText = (time: Time) => (typeof time === "number" ? axisTime(time) : String(time));

const toData = (point: Point): AreaData<UTCTimestamp> => ({ time: point.time as UTCTimestamp, value: point.value });

/**
 * The one main chart: an area of the selected ticker's buffer since page load. The chart is created once
 * in an effect and removed in its cleanup; a selection change loads that ticker's buffer with setData and
 * every later accepted point goes through update, so a user's pan is not reset by a tick. Once the buffer is
 * full each new second drops its oldest point, and the chart reloads the buffer to match.
 */
export function PriceChart({ ticker }: { ticker: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Area"> | null>(null);

  useEffect(() => {
    const theme = chartTheme();
    const chart = createChart(ref.current!, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: theme.panel },
        textColor: theme.muted,
        fontFamily: theme.fontFamily,
        fontSize: 12,
        attributionLogo: true,
      },
      grid: { vertLines: { color: theme.lineSubtle }, horzLines: { color: theme.lineSubtle } },
      crosshair: {
        vertLine: { color: theme.line, labelBackgroundColor: theme.raised },
        horzLine: { color: theme.line, labelBackgroundColor: theme.raised },
      },
      rightPriceScale: {
        visible: true,
        minimumWidth: 64,
        scaleMargins: { top: 0.1, bottom: 0.1 },
        borderColor: theme.line,
      },
      timeScale: {
        timeVisible: true,
        secondsVisible: true,
        rightOffset: 4,
        borderColor: theme.line,
        tickMarkFormatter: timeText,
      },
      localization: { timeFormatter: timeText },
      handleScroll: true,
      handleScale: true,
    });
    chartRef.current = chart;
    seriesRef.current = chart.addSeries(AreaSeries, {
      lineColor: theme.primary,
      topColor: theme.fillTop,
      bottomColor: theme.fillBottom,
      lineWidth: 2,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
      lastValueVisible: true,
      priceLineVisible: true,
    });
    return () => {
      chartRef.current = null;
      seriesRef.current = null;
      chart.remove();
    };
  }, []);

  useEffect(() => {
    const el = ref.current!;
    const chart = chartRef.current!;
    const series = seriesRef.current!;
    const theme = chartTheme();
    const showCount = () => {
      el.dataset.pointCount = String(ticker === null ? 0 : pointsOf(ticker).length);
      el.dataset.drawnCount = String(series.data().length);
    };

    const load = () => {
      series.setData(ticker === null ? [] : pointsOf(ticker).map(toData));
      chart.timeScale().fitContent();
      showCount();
    };
    load();

    const offSeries =
      ticker === null
        ? () => {}
        : subscribeSeries(ticker, (change) => {
            if (change.kind === "reset" || change.trimmed) return load();
            series.update(toData(change.point));
            showCount();
            if (pointsOf(ticker).length <= FIT_POINTS) chart.timeScale().fitContent();
          });

    let fresh: boolean | null = null;
    const showStatus = () => {
      const status = ticker === null ? "unavailable" : statusOf(ticker);
      if (el.dataset.status !== status) el.dataset.status = status;
      if (fresh === (status === "fresh")) return;
      fresh = status === "fresh";
      series.applyOptions(
        fresh
          ? { lineColor: theme.primary, topColor: theme.fillTop, bottomColor: theme.fillBottom }
          : { lineColor: theme.muted, topColor: "transparent", bottomColor: "transparent" },
      );
    };
    showStatus();
    const offQuotes = quotesStore.subscribe(showStatus);
    const offClock = clockStore.subscribe(showStatus);

    return () => {
      offSeries();
      offQuotes();
      offClock();
    };
  }, [ticker]);

  return (
    <div
      ref={ref}
      data-testid="chart-canvas"
      role={ticker === null ? undefined : "img"}
      aria-label={ticker === null ? undefined : `Price chart for ${ticker} since page load`}
      className="absolute inset-0"
    />
  );
}
