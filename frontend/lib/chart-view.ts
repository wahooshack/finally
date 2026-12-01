export type ChartState = "empty" | "waiting" | "collecting" | "ready";

/** The main chart's content state: no ticker, no price yet, one point so far, or a drawable line. */
export function chartState(ticker: string | null, hasPrice: boolean, points: number): ChartState {
  if (ticker === null) return "empty";
  if (!hasPrice) return "waiting";
  return points < 2 ? "collecting" : "ready";
}

export const CHART_TEXT: Record<"empty" | "waiting" | "collecting", string> = {
  empty: "Add a ticker to see its chart",
  waiting: "Waiting for the first quote",
  collecting: "Collecting prices since page load",
};

const two = (n: number) => String(n).padStart(2, "0");

/** Local 24-hour HH:MM:SS of a Unix-seconds time; the timestamp itself is never shifted. */
export function axisTime(seconds: number): string {
  const at = new Date(seconds * 1000);
  return `${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`;
}

/** The main chart refits to its data on every update while it holds at most this many points. */
export const FIT_POINTS = 60;
