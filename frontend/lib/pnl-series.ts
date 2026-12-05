import type { UTCTimestamp } from "lightweight-charts";
import type { HistoryPoint } from "./types";

export type PnlDatum = { time: UTCTimestamp; value: number } | { time: UTCTimestamp };
export interface ResetMarker {
  time: UTCTimestamp;
  text: "Simulator reset";
}

interface Entry {
  time: number;
  value: number | null;
  session: number;
}

/** Server-ordered points to entries: one per second (the last wins), each tagged with its session index. */
function entries(points: HistoryPoint[]): Entry[] {
  const out: Entry[] = [];
  let session = 0;
  let key: string | null = null;
  for (const p of points) {
    const next = `${p.session_id}|${p.market_mode}`;
    if (key !== null && next !== key) session += 1;
    key = next;
    const entry = { time: Math.floor(Date.parse(p.recorded_at) / 1000), value: p.total_value, session };
    if (out.length > 0 && out[out.length - 1].time === entry.time) out[out.length - 1] = entry;
    else out.push(entry);
  }
  return out;
}

/**
 * History points to chart data: a null total is a whitespace point, a whitespace point is inserted one
 * second after the last point of a session (when there is room) so the line never joins two sessions,
 * and each later session's first real point carries a reset marker. Times are strictly ascending.
 */
export function toSeries(points: HistoryPoint[]): { data: PnlDatum[]; markers: ResetMarker[] } {
  const data: PnlDatum[] = [];
  const markers: ResetMarker[] = [];
  const marked = new Set<number>();
  let previous: Entry | null = null;
  for (const e of entries(points)) {
    if (previous && e.session !== previous.session && previous.time + 1 < e.time) {
      data.push({ time: (previous.time + 1) as UTCTimestamp });
    }
    const time = e.time as UTCTimestamp;
    if (e.value === null) data.push({ time });
    else {
      data.push({ time, value: e.value });
      if (e.session > 0 && !marked.has(e.session)) {
        marked.add(e.session);
        markers.push({ time, text: "Simulator reset" });
      }
    }
    previous = e;
  }
  return { data, markers };
}
