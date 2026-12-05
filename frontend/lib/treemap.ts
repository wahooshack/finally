export interface TreemapItem {
  key: string;
  weight: number;
}

export interface TreemapRect {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The worst aspect ratio of a row of areas laid along a side of the given length. */
function worst(areas: number[], side: number): number {
  const sum = areas.reduce((s, a) => s + a, 0);
  const max = Math.max(...areas);
  const min = Math.min(...areas);
  return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
}

/** Lay one row along the shorter side of the free box; returns its rectangles and shrinks the box. */
function layRow(row: { key: string; area: number }[], box: Box): TreemapRect[] {
  const sum = row.reduce((s, r) => s + r.area, 0);
  const out: TreemapRect[] = [];
  if (box.w >= box.h) {
    const width = sum / box.h;
    let y = box.y;
    for (const r of row) {
      const h = r.area / width;
      out.push({ key: r.key, x: box.x, y, w: width, h });
      y += h;
    }
    box.x += width;
    box.w -= width;
  } else {
    const height = sum / box.w;
    let x = box.x;
    for (const r of row) {
      const w = r.area / height;
      out.push({ key: r.key, x, y: box.y, w, h: height });
      x += w;
    }
    box.y += height;
    box.h -= height;
  }
  return out;
}

/** Squarified treemap (Bruls, Huizing, van Wijk): rectangles with areas proportional to weight, largest first. */
export function squarify(items: TreemapItem[], width: number, height: number): TreemapRect[] {
  const kept = items.filter((i) => i.weight > 0).sort((a, b) => b.weight - a.weight);
  const total = kept.reduce((s, i) => s + i.weight, 0);
  if (kept.length === 0 || width <= 0 || height <= 0) return [];
  const scale = (width * height) / total;
  const box: Box = { x: 0, y: 0, w: width, h: height };
  const out: TreemapRect[] = [];
  let row: { key: string; area: number }[] = [];
  for (const item of kept) {
    const next = { key: item.key, area: item.weight * scale };
    const side = Math.min(box.w, box.h);
    const areas = row.map((r) => r.area);
    if (row.length === 0 || worst([...areas, next.area], side) <= worst(areas, side)) {
      row.push(next);
    } else {
      out.push(...layRow(row, box));
      row = [next];
    }
  }
  out.push(...layRow(row, box));
  return out;
}

const UP = "63, 185, 80";
const DOWN = "248, 81, 73";

/** Green at zero and above, red below; stronger with the size of the move, full strength from 10%. */
export function tileColor(pnlPercent: number): string {
  const alpha = Number((0.25 + (0.65 * Math.min(Math.abs(pnlPercent), 10)) / 10).toFixed(3));
  return `rgba(${pnlPercent >= 0 ? UP : DOWN}, ${alpha})`;
}
