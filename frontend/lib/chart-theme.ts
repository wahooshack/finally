export interface ChartTheme {
  primary: string;
  muted: string;
  panel: string;
  raised: string;
  line: string;
  lineSubtle: string;
  fillTop: string;
  fillBottom: string;
  fontFamily: string;
}

let theme: ChartTheme | null = null;

/** The chart colours, read once from the CSS custom properties. Call it from effects only. */
export function chartTheme(): ChartTheme {
  if (theme) return theme;
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  theme = {
    primary: read("--color-primary"),
    muted: read("--color-muted"),
    panel: read("--color-panel"),
    raised: read("--color-raised"),
    line: read("--color-line"),
    lineSubtle: read("--color-line-subtle"),
    fillTop: read("--color-chart-fill-top"),
    fillBottom: read("--color-chart-fill-bottom"),
    fontFamily: read("--font-mono"),
  };
  return theme;
}
