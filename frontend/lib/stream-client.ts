import { backoffMs, onError, onOpen, onTick, START } from "./connection";
import { clockStore, connectionStore, feedStore, quotesStore, startClock } from "./market-store";
import type { FeedEvent, QuoteFrame } from "./types";

const STREAM_URL = "/api/stream/prices";
/** EventSource.CLOSED; the browser gave up on the stream and will not retry by itself. */
const CLOSED = 2;

/** Advance the connection on the shared clock; the state only changes when a rule says so. */
function tick() {
  const current = connectionStore.get();
  const next = onTick(current, clockStore.get());
  if (next !== current) connectionStore.set(next);
}

/**
 * The only owner of the EventSource. Writes quotes, feed and connection to the stores
 * and runs the shared clock. Returns the cleanup that stops all of it.
 */
export function connectStream(): () => void {
  let source: EventSource | null = null;
  let reopen: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;

  function open() {
    const es = new EventSource(STREAM_URL);
    source = es;
    es.onopen = () => {
      attempt = 0;
      feedStore.set(null);
      connectionStore.set(onOpen());
    };
    es.onerror = () => {
      const closed = es.readyState === CLOSED;
      connectionStore.set(onError(connectionStore.get(), Date.now(), closed));
      if (closed) reopen = setTimeout(open, backoffMs(attempt++));
    };
    es.onmessage = (event) => quotesStore.set(JSON.parse(event.data) as QuoteFrame);
    es.addEventListener("feed_status", (event) => {
      feedStore.set(JSON.parse((event as MessageEvent).data) as FeedEvent);
    });
  }

  connectionStore.set(START);
  const stopClock = startClock();
  const offTick = clockStore.subscribe(tick);
  open();

  return () => {
    clearTimeout(reopen);
    offTick();
    stopClock();
    source?.close();
  };
}
