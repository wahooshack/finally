"use client";

import {
  ColorType,
  createChart,
  createSeriesMarkers,
  LineSeries,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type Time,
} from "lightweight-charts";
import { useEffect, useRef } from "react";
import { chartTheme } from "../lib/chart-theme";
import { formatSignedUsd } from "../lib/format";
import { historyStore, startHistory } from "../lib/history-sync";
import { useStore } from "../lib/market-store";
import { toSeries } from "../lib/pnl-series";
import { Panel } from "./Panel";

const INITIAL_BALANCE = 10000;
const LINE = "absolute inset-0 z-10 flex items-center justify-center bg-panel p-4 text-xs text-muted";

/** The last snapshot's profit, or -- when it is a gap or there is none. */
function Profit() {
  const last = useStore(historyStore, (points) => points?.at(-1)?.total_value ?? null);
  return (
    <span data-testid="pnl-profit" className="text-xs text-muted">
      Profit {last === null ? "--" : formatSignedUsd(last - INITIAL_BALANCE)}
    </span>
  );
}

/** Total portfolio value over the last 24 hours, with a $10,000 start line, gaps and reset markers. */
export function PnlPanel() {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const points = useStore(historyStore, (p) => p);
  const empty = points === null || points.every((p) => p.total_value === null);

  useEffect(() => startHistory(), []);

  useEffect(() => {
    const theme = chartTheme();
    const chart = createChart(ref.current!, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: theme.panel },
        textColor: theme.muted,
        fontFamily: theme.fontFamily,
        fontSize: 12,
        attributionLogo: false,
      },
      grid: { vertLines: { color: theme.lineSubtle }, horzLines: { color: theme.lineSubtle } },
      rightPriceScale: { borderColor: theme.line, minimumWidth: 64 },
      timeScale: { timeVisible: true, secondsVisible: false, borderColor: theme.line },
    });
    const series = chart.addSeries(LineSeries, {
      color: theme.primary,
      lineWidth: 2,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    series.createPriceLine({
      price: INITIAL_BALANCE,
      color: theme.muted,
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: "Start $10,000",
    });
    chartRef.current = chart;
    seriesRef.current = series;
    markersRef.current = createSeriesMarkers(series, []);
    return () => {
      chartRef.current = null;
      seriesRef.current = null;
      markersRef.current = null;
      chart.remove();
    };
  }, []);

  useEffect(() => {
    const { data, markers } = toSeries(points ?? []);
    seriesRef.current!.setData(data);
    markersRef.current!.setMarkers(
      markers.map((m) => ({ time: m.time, position: "aboveBar", shape: "circle", color: chartTheme().muted, text: m.text })),
    );
    chartRef.current!.timeScale().fitContent();
    ref.current!.dataset.pointCount = String(data.filter((d) => "value" in d).length);
  }, [points]);

  return (
    <Panel title="P&L" id="pnl" actions={<Profit />}>
      <div className="relative min-h-0 flex-1">
        <div ref={ref} data-testid="pnl-chart" className="absolute inset-0" />
        {empty && <div className={LINE}>{points === null ? "Loading history" : "Collecting history"}</div>}
      </div>
    </Panel>
  );
}
