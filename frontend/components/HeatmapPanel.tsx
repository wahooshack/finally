"use client";

import { useEffect, useRef, useState } from "react";
import { formatChange } from "../lib/format";
import { clockStore, quotesStore, useStores } from "../lib/market-store";
import { portfolioStore } from "../lib/portfolio-sync";
import { squarify, tileColor } from "../lib/treemap";
import { Panel } from "./Panel";
import { valued } from "./PositionsPanel";

const STORES = [portfolioStore, quotesStore, clockStore];
const LINE = "flex flex-1 items-center justify-center p-4 text-xs text-muted";

type Tile = { ticker: string; value: number; pnlPercent: number };
type View = { kind: "loading" | "empty" | "waiting" } | { kind: "tiles"; tiles: Tile[] };

/** What the heatmap shows, as a string so the store selector stays a primitive. */
function viewKey(): string {
  const { positions } = portfolioStore.get();
  const v = valued();
  if (v === null || positions === null) return JSON.stringify({ kind: "loading" });
  if (positions.length === 0) return JSON.stringify({ kind: "empty" });
  if (v.status !== "fresh") return JSON.stringify({ kind: "waiting" });
  const tiles = positions.map((p, i) => ({
    ticker: p.ticker,
    value: v.rows[i].marketValue as number,
    pnlPercent: v.rows[i].pnlPercent as number,
  }));
  return JSON.stringify({ kind: "tiles", tiles });
}

/** The box size, measured with a ResizeObserver. */
function useSize(ref: React.RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

function Tiles({ tiles }: { tiles: Tile[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(ref);
  const total = tiles.reduce((s, t) => s + t.value, 0);
  const byTicker = new Map(tiles.map((t) => [t.ticker, t]));
  const rects = squarify(
    tiles.map((t) => ({ key: t.ticker, weight: t.value })),
    w,
    h,
  );
  return (
    <div ref={ref} className="relative min-h-0 flex-1" role="list" aria-label="Holdings by weight">
      {rects.map((r) => {
        const tile = byTicker.get(r.key)!;
        const weight = Math.round((tile.value / total) * 100);
        const change = formatChange(tile.pnlPercent);
        return (
          <div
            key={r.key}
            role="listitem"
            data-testid={`heatmap-tile-${r.key}`}
            aria-label={`${r.key} ${weight}% of holdings, P&L ${change}`}
            className="absolute flex flex-col items-center justify-center overflow-hidden border border-panel text-xs"
            style={{ left: r.x, top: r.y, width: r.w, height: r.h, background: tileColor(tile.pnlPercent) }}
          >
            <span className="font-semibold">{r.key}</span>
            <span>{change}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Holdings sized by market value and colored by P&L; cash is not included. */
export function HeatmapPanel() {
  const view = JSON.parse(useStores(STORES, viewKey)) as View;
  return (
    <Panel title="Heatmap" id="heatmap">
      {view.kind === "loading" && <div className={LINE}>Loading heatmap</div>}
      {view.kind === "empty" && <div className={LINE}>No positions yet</div>}
      {view.kind === "waiting" && <div className={LINE}>Waiting for fresh prices</div>}
      {view.kind === "tiles" && <Tiles tiles={view.tiles} />}
    </Panel>
  );
}
