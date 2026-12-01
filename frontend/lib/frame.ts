import type { QuoteFrame } from "./types";

export function filterFrame(frame: QuoteFrame, _keep: (ticker: string) => boolean, _session: string | null): QuoteFrame {
  return frame;
}
