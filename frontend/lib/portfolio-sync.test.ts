import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heldStore } from "./market-store";
import { executeTrade, portfolioStore, refetchPortfolio, startPortfolio } from "./portfolio-sync";

interface Reply {
  status?: number;
  json?: unknown;
}

let portfolioReplies: Reply[];
let log: { method: string; path: string }[];
let stop: () => void;

function portfolioJson(version: number, cash: number, positions: unknown[]) {
  return { state_version: version, cash_balance: cash, positions };
}

const AAPL_POSITION = { ticker: "AAPL", quantity: 1, avg_cost: 190.5 };

const TRADE_BODY = {
  request_id: "b8d1166c-9163-45ae-ae3d-3676840f6950",
  status: "executed",
  state_version: 2,
  trade: {
    id: "9c026acc-2632-48ec-b559-abde9b566e38",
    ticker: "AAPL",
    side: "buy",
    quantity: 1,
    price: 190.5,
    total: 190.5,
    executed_at: "2026-11-16T15:00:01.000Z",
    quoted_at: "2026-11-16T15:00:00.000Z",
    fetched_at: "2026-11-16T15:00:00.000Z",
  },
  cash_balance: 9809.5,
  position: AAPL_POSITION,
  watchlist_added: false,
};

const portfolioGets = () => log.filter((entry) => entry.method === "GET" && entry.path === "/api/portfolio").length;
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  portfolioReplies = [];
  log = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const path = new URL(url, "http://localhost").pathname;
    log.push({ method, path });
    if (path === "/api/portfolio/trade") return new Response(JSON.stringify(TRADE_BODY));
    if (path === "/api/watchlist") {
      return new Response(JSON.stringify({ state_version: 2, feed_status: "healthy", items: [] }));
    }
    const reply = portfolioReplies.shift() ?? {};
    return new Response(JSON.stringify(reply.json ?? portfolioJson(1, 10000, [])), { status: reply.status ?? 200 });
  });
});

afterEach(() => {
  stop?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a committed trade", () => {
  it("shows at once while a retry is pending", async () => {
    stop = startPortfolio();
    await flush();
    expect(portfolioStore.get().version).toBe(1);

    portfolioReplies = [{ status: 500 }];
    await refetchPortfolio();
    expect(portfolioStore.get().stale).toBe(true);

    expect(await executeTrade("AAPL", "buy", 1, null)).toBe("ok");
    const shown = portfolioStore.get();
    expect(shown.cash).toBe(9809.5);
    expect(shown.version).toBe(2);
    expect(shown.positions).toEqual([AAPL_POSITION]);
    expect(heldStore.get()).toEqual(["AAPL"]);

    const quote = { price: 190.5, status: "fresh" };
    portfolioReplies = [{ json: portfolioJson(2, 9809.5, [{ ...AAPL_POSITION, quote }]) }];
    await vi.advanceTimersByTimeAsync(3000);
    expect(portfolioGets()).toBe(3);
    expect(portfolioStore.get().stale).toBe(false);
    expect(portfolioStore.get().version).toBe(2);
  });
});
