"use client";

import { oldestSourceAge } from "../lib/age";
import { shownFeed, type ConnectionState } from "../lib/connection";
import {
  clockStore,
  connectionStore,
  feedStore,
  quotesStore,
  useStore,
  useStores,
} from "../lib/market-store";
import type { FeedStatus } from "../lib/types";
import { watchlistStore } from "../lib/watchlist-sync";
import { StatusShape, type Shape } from "./StatusShape";

interface SlotProps {
  label: string;
  testId: string;
  hint: string;
}

/** A labelled header value that stays "--" until the portfolio API exists (D-03). */
function Slot({ label, testId, hint }: SlotProps) {
  return (
    <div className="flex items-baseline gap-1 whitespace-nowrap">
      <span className="text-xs text-muted">{label}</span>
      <span data-testid={testId} aria-label={hint} className="text-sm font-semibold leading-[1.2]">
        --
      </span>
    </div>
  );
}

function Divider() {
  return <div aria-hidden="true" className="h-4 w-px shrink-0 bg-line" />;
}

const CONNECTION: Record<ConnectionState, { shape: Shape; color: string; word: string }> = {
  connecting: { shape: "half", color: "text-accent", word: "Connecting" },
  connected: { shape: "circle", color: "text-up", word: "Connected" },
  reconnecting: { shape: "half", color: "text-accent", word: "Reconnecting" },
  disconnected: { shape: "cross", color: "text-down", word: "Disconnected" },
};

const FEED: Record<FeedStatus | "unknown", { shape: Shape; color: string; word: string }> = {
  healthy: { shape: "circle", color: "text-up", word: "Healthy" },
  starting: { shape: "half", color: "text-accent", word: "Starting" },
  degraded: { shape: "diamond", color: "text-accent", word: "Degraded" },
  unknown: { shape: "ring", color: "text-muted", word: "Unknown" },
};

/** A shape and a word inside a polite live region, so a change is announced once. */
function State({ testId, shape, color, word, children }: {
  testId: string;
  shape: Shape;
  color: string;
  word: string;
  children?: React.ReactNode;
}) {
  return (
    <span role="status" data-testid={testId} className="flex items-center gap-1 whitespace-nowrap">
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
  const { shape, color, word } = FEED[feed];
  return (
    <div className="flex items-center gap-1">
      <span className="text-xs text-muted">Feed</span>
      <State testId="feed-status" shape={shape} color={color} word={word}>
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
      <Slot label="Total" testId="header-total" hint="Total value not available yet" />
      <Slot label="Cash" testId="header-cash" hint="Cash not available yet" />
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
