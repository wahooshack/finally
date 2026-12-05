import { backoffMs, onError, onOpen, onTick, START } from "./connection";
import { filterFrame } from "./frame";
import {
  clockStore,
  connectionStore,
  feedStore,
  quotesStore,
  restartStore,
  sessionStore,
  startClock,
} from "./market-store";
import { refetchHistory } from "./history-sync";
import { onPortfolioVersion, restartPortfolio } from "./portfolio-sync";
import { onTradesVersion, restartTrades } from "./trades-sync";
import { decideRestart } from "./restart";
import { clearSeries, pushFrame } from "./series";
import type { FeedEvent, QuoteFrame } from "./types";
import { isDisplayed, onStateVersion, restartWatchlist } from "./watchlist-sync";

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
    es.onmessage = (event) => {
      const frame = filterFrame(JSON.parse(event.data) as QuoteFrame, isDisplayed, sessionStore.get());
      quotesStore.set(frame);
      pushFrame(frame);
    };
    es.addEventListener("feed_status", (event) => {
      const feed = JSON.parse((event as MessageEvent).data) as FeedEvent;
      if (decideRestart(sessionStore.get(), feed.session_id)) {
        quotesStore.set({});
        clearSeries();
        restartStore.set({ sessionId: feed.session_id, mode: feed.market_mode });
        sessionStore.set(feed.session_id);
        restartWatchlist();
        restartPortfolio();
        restartTrades();
        void refetchHistory();
      }
      sessionStore.set(feed.session_id);
      feedStore.set(feed);
      onStateVersion(feed.state_version);
      onPortfolioVersion(feed.state_version);
      onTradesVersion(feed.state_version);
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
