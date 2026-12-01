export type ChartState = "empty" | "waiting" | "collecting" | "ready";

/** Compiling stubs so the tests can fail on their assertions; replaced by the implementation. */
export function chartState(_ticker: string | null, _hasPrice: boolean, _points: number): ChartState {
  return "empty";
}

export const CHART_TEXT: Record<"empty" | "waiting" | "collecting", string> = {
  empty: "",
  waiting: "",
  collecting: "",
};

export function axisTime(_seconds: number): string {
  return "";
}

export const FIT_POINTS = 0;
