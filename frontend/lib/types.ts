/** PLAN section 8 REST and SSE contract types. */

export type QuoteStatus = "fresh" | "stale" | "unavailable";
export type FeedStatus = "starting" | "healthy" | "degraded";
export type MarketMode = "simulator" | "massive";
export type Direction = "up" | "down" | "flat";

export interface Quote {
  price: number | null;
  quoted_at: string | null;
  fetched_at: string | null;
  status: QuoteStatus;
  session_id: string;
  session_baseline: number | null;
  session_change_percent: number | null;
  previous_price: number | null;
  change: number | null;
  change_percent: number | null;
  direction: Direction | null;
}

export interface WatchlistItem extends Quote {
  ticker: string;
  added_at: string;
}

export interface WatchlistResponse {
  state_version: number;
  feed_status: FeedStatus;
  items: WatchlistItem[];
}

export type QuoteFrame = Record<string, Quote & { ticker: string; timestamp: number | null }>;

export type TradeSide = "buy" | "sell";

export interface TradeResponse {
  request_id: string;
  status: "executed";
  state_version: number;
  trade: {
    id: string;
    ticker: string;
    side: TradeSide;
    quantity: number;
    price: number;
    total: number;
    executed_at: string;
    quoted_at: string;
    fetched_at: string;
  };
  cash_balance: number;
  position: { ticker: string; quantity: number; avg_cost: number } | null;
  watchlist_added: boolean;
}

/** A position as stored: the numbers the API sent, unrounded. */
export interface Holding {
  ticker: string;
  quantity: number;
  avg_cost: number;
}

export interface PortfolioPosition extends Holding {
  current_price: number | null;
  market_value: number | null;
  unrealized_pnl: number | null;
  pnl_percent: number | null;
  quote: Quote;
}

export interface PortfolioResponse {
  state_version: number;
  as_of: string;
  cash_balance: number;
  total_value: number | null;
  profit: number | null;
  valuation_status: QuoteStatus;
  positions: PortfolioPosition[];
}

export interface FeedEvent {
  feed_status: FeedStatus;
  market_mode: MarketMode;
  session_id: string;
  state_version: number;
  chat_revision: number;
}

export type ChatActionStatus = "pending" | "executed" | "rejected" | "skipped";

/** One recorded chat action (PLAN 9): the validated input plus its backend outcome. */
export interface ChatAction {
  action_id: string;
  type: "trade" | "watchlist_add" | "watchlist_remove";
  ticker: string;
  side?: TradeSide;
  quantity?: number;
  status: ChatActionStatus;
  result: Record<string, unknown> | null;
  error: { code: string; detail: string } | null;
}

export type ChatStatus = "running" | "completed" | "partial" | "failed";

export interface ChatMessage {
  id: string;
  sequence: number;
  request_id: string;
  role: "user" | "assistant";
  content: string;
  status: ChatStatus | null;
  actions: ChatAction[] | null;
  created_at: string;
}

export interface ChatResponse {
  request_id: string;
  status: ChatStatus;
  message: string;
  actions: ChatAction[];
}

export interface ChatHistory {
  chat_revision: number;
  messages: ChatMessage[];
}

/** One row of GET /api/portfolio/trades. */
export type TradeRow = TradeResponse["trade"];

export interface TradesResponse {
  state_version: number;
  trades: TradeRow[];
}

export interface HistoryPoint {
  id: string;
  recorded_at: string;
  session_id: string;
  market_mode: MarketMode;
  state_version: number;
  total_value: number | null;
  valuation_status: "fresh" | "stale" | "unavailable";
}

export interface HistoryResponse {
  metric: "total_value";
  currency: "USD";
  initial_balance: number;
  points: HistoryPoint[];
}
