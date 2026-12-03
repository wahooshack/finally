"use client";

import { oldestSourceAge } from "../lib/age";
import { shownFeed } from "../lib/connection";
import {
  clockStore,
  connectionStore,
  feedStore,
  quotesStore,
  sessionStore,
  useStore,
  useStores,
} from "../lib/market-store";
import { statusOf } from "../lib/live-quote";
import { portfolioStore } from "../lib/portfolio-sync";
import type { FeedStatus } from "../lib/types";
import { headerCash, headerTotal } from "../lib/valuation";
import { watchlistStore } from "../lib/watchlist-sync";
import { CONNECTION } from "./status-words";
import { StatusShape, type Shape } from "./StatusShape";

interface MoneyProps {
  label: string;
  testId: string;
  text: string;
  hidden: string;
}

/** A label and its amount as adjacent real text; a blank amount is `--` plus a spoken reason, never an aria-label. */
function Money({ label, testId, text, hidden }: MoneyProps) {
  return (
    <div className="flex items-baseline gap-1 whitespace-nowrap">
      <span className="text-xs text-muted">{label}</span>
      <span data-testid={testId} title={hidden || undefined} className="text-sm font-semibold leading-[1.2]">
        {hidden ? (
          <>
            <span aria-hidden="true" className="text-muted">
              {text}
            </span>
            <span className="sr-only">{hidden}</span>
          </>
        ) : (
          text
        )}
      </span>
    </div>
  );
}

/** Cash plus quantity times the live price of every holding, each judged by its effective status. */
function currentTotal() {
  const { cash, positions } = portfolioStore.get();
  return headerTotal(cash, positions, (ticker) => ({
    price: quotesStore.get()[ticker]?.price ?? null,
    status: statusOf(ticker),
  }));
}

const TOTAL_STORES = [portfolioStore, quotesStore, clockStore];

function TotalSlot() {
  const text = useStores(TOTAL_STORES, () => currentTotal().text);
  const hidden = useStores(TOTAL_STORES, () => currentTotal().hidden);
  return <Money label="Total" testId="header-total" text={text} hidden={hidden} />;
}

function CashSlot() {
  const text = useStore(portfolioStore, (s) => headerCash(s.cash).text);
  const hidden = useStore(portfolioStore, (s) => headerCash(s.cash).hidden);
  return <Money label="Cash" testId="header-cash" text={text} hidden={hidden} />;
}

function Divider() {
  return <div aria-hidden="true" className="h-4 w-px shrink-0 bg-line" />;
}

const FEED: Record<FeedStatus | "unknown", { shape: Shape; color: string; word: string }> = {
  healthy: { shape: "circle", color: "text-up", word: "Healthy" },
  starting: { shape: "half", color: "text-accent", word: "Starting" },
  degraded: { shape: "diamond", color: "text-accent", word: "Degraded" },
  unknown: { shape: "ring", color: "text-muted", word: "Unknown" },
};

/** A shape and a word inside a polite live region, so a change is announced once. */
function State({ testId, shape, color, word, sessionId, children }: {
  testId: string;
  shape: Shape;
  color: string;
  word: string;
  sessionId?: string;
  children?: React.ReactNode;
}) {
  return (
    <span
      role="status"
      data-testid={testId}
      data-session-id={sessionId}
      className="flex items-center gap-1 whitespace-nowrap"
    >
      <StatusShape shape={shape} className={color} />
      <span className="text-sm font-semibold leading-[1.2]">{word}</span>
      {children && " "}
      {children}
    </span>
  );
}

function ConnectionSegment() {
  const state = useStore(connectionStore, (c) => c.state);
  const { shape, color, word } = CONNECTION[state];
  return (
    <div className="flex items-center gap-1">
      <span className="text-xs text-muted">Connection</span>
      <State testId="connection-status" shape={shape} color={color} word={word} />
    </div>
  );
}

function FeedSegment() {
  const feed = useStores([connectionStore, feedStore], () =>
    shownFeed(connectionStore.get().state, feedStore.get()?.feed_status ?? null),
  );
  const mode = useStores([connectionStore, feedStore], () =>
    feed === "unknown" ? null : feedStore.get()?.market_mode ?? null,
  );
  const sessionId = useStore(sessionStore, (id) => id ?? undefined);
  const { shape, color, word } = FEED[feed];
  return (
    <div className="flex items-center gap-1">
      <span className="text-xs text-muted">Feed</span>
      <State testId="feed-status" shape={shape} color={color} word={word} sessionId={sessionId}>
        {mode && <span className="text-xs text-muted">{mode === "simulator" ? "Simulator" : "Massive"}</span>}
      </State>
    </div>
  );
}

function SourceAgeSegment() {
  const age = useStores([quotesStore, watchlistStore, clockStore], () =>
    oldestSourceAge(
      (watchlistStore.get().tickers ?? []).map((ticker) => quotesStore.get()[ticker]?.quoted_at ?? null),
      clockStore.get(),
    ),
  );
  return (
    <div
      title="Age of the oldest source quote among the watchlist tickers"
      className="flex items-center gap-1 whitespace-nowrap"
    >
      <span className="text-xs text-muted">Source age</span>
      <span data-testid="source-age" className="text-sm font-semibold leading-[1.2]">
        {age}
      </span>
    </div>
  );
}

/** 40px header: wordmark, Total and Cash slots, then connection, feed and source age as separate segments. */
export function Header() {
  return (
    <header className="flex h-10 items-center gap-4 overflow-hidden rounded-sm border border-line bg-panel px-2">
      <div className="text-xl font-semibold leading-[1.2] whitespace-nowrap">
        Fin<span className="text-accent">Ally</span>
      </div>
      <TotalSlot />
      <CashSlot />
      <div className="flex-1" />
      <Divider />
      <ConnectionSegment />
      <Divider />
      <FeedSegment />
      <Divider />
      <SourceAgeSegment />
    </header>
  );
}
