import type { QuoteStatus } from "../lib/types";
import { StatusShape } from "./StatusShape";
import { QUOTE_SHAPE, QUOTE_SHAPE_COLOR, QUOTE_WORD, QUOTE_WORD_COLOR } from "./status-words";

/** A quote status as a shape, a hidden "Status" label and the word; the same markup in a row and in the chart header. */
export function QuoteState({ status, testId }: { status: QuoteStatus; testId: string }) {
  return (
    <span className="flex items-center gap-1">
      <StatusShape shape={QUOTE_SHAPE[status]} className={QUOTE_SHAPE_COLOR[status]} />
      <span className="sr-only">Status</span>
      <span data-testid={testId} className={QUOTE_WORD_COLOR[status]}>
        {QUOTE_WORD[status]}
      </span>
    </span>
  );
}
