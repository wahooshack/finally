/** Add and remove: one request ID per action, the mutation message, and the deferred work queued through the loader. */
import { heldStore } from "./market-store";
import { withOneRetry } from "./request";
import { normalizeTicker, tickerError } from "./ticker";
import { API, hold, refetch, track } from "./watchlist-load";
import { outcomeMessage, removedAnnouncement, type Outcome } from "./watchlist-state";
import { patch, watchlistStore } from "./watchlist-store";

/** Drop the mutation message, for the next keystroke. */
export function clearMessage() {
  if (watchlistStore.get().message) patch({ message: null });
}

async function attempt(url: string, init: RequestInit): Promise<Outcome> {
  const response = await fetch(url, init);
  if (response.status !== 200) return { kind: "answer", code: response.status, status: null, version: null };
  const body = await response.json();
  return { kind: "answer", code: 200, status: body.status, version: body.state_version ?? 0 };
}

function send(ticker: string): Promise<Outcome> {
  return withOneRetry((id) =>
    attempt(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request_id: id, ticker }),
    }),
  );
}

/** Add a ticker. The announcement and the scroll wait until the list on screen shows the change. */
export async function addTicker(raw: string): Promise<"ok" | "invalid" | "failed"> {
  patch({ message: null, announcement: "" });
  const ticker = normalizeTicker(raw);
  const problem = tickerError(ticker);
  if (problem) {
    patch({ message: { text: problem, tone: "error", from: "add" } });
    return "invalid";
  }

  const sentIn = watchlistStore.get().generation;
  const release = hold(ticker);
  const outcome = await send(ticker);
  const result = afterAdd(ticker, sentIn, outcome);
  release();
  return result;
}

/** The synchronous part after an add answer, so the ticker stays own until its pending entry exists. */
function afterAdd(ticker: string, sentIn: number, outcome: Outcome): "ok" | "failed" {
  const message = outcomeMessage("add", ticker, outcome);
  if (message) patch({ message });

  if (outcome.kind === "network") {
    track(sentIn, { ticker, version: 0, announce: null, reveal: null });
    void refetch();
    return "failed";
  }
  if (outcome.code !== 200 || (outcome.status !== "added" && outcome.status !== "unchanged")) return "failed";

  const version = outcome.version ?? 0;
  track(
    sentIn,
    outcome.status === "added"
      ? { ticker, version, announce: `${ticker} added to the watchlist.`, reveal: "scroll" }
      : { ticker, version, announce: null, reveal: "select" },
  );
  void refetch();
  return "ok";
}

/** Remove a ticker. The announcement waits until the list on screen no longer shows the row. */
export async function removeTicker(ticker: string): Promise<void> {
  patch({ message: null, announcement: "" });
  const sentIn = watchlistStore.get().generation;
  const release = hold(ticker);
  const outcome = await withOneRetry((id) =>
    attempt(`${API}/${encodeURIComponent(ticker)}?request_id=${id}`, { method: "DELETE" }),
  );
  afterRemove(ticker, sentIn, outcome);
  release();
}

/** The synchronous part after a remove answer, so the ticker stays own until its pending entry exists. */
function afterRemove(ticker: string, sentIn: number, outcome: Outcome): void {
  const held = heldStore.get().includes(ticker);
  const message = outcomeMessage("remove", ticker, outcome, held);
  if (message) patch({ message });

  if (outcome.kind === "network" || outcome.code === 404) {
    track(sentIn, { ticker, version: 0, announce: null, reveal: null });
    void refetch();
    return;
  }
  if (outcome.code !== 200 || outcome.status !== "removed") return;

  const version = outcome.version ?? 0;
  track(sentIn, { ticker, version, announce: removedAnnouncement(ticker, held), reveal: null });
  void refetch();
}
