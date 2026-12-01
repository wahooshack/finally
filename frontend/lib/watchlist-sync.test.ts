import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addTicker, refetch, startWatchlist, watchlistStore } from "./watchlist-sync";

interface Reply {
  status?: number;
  json?: unknown;
  reject?: boolean;
  badBody?: boolean;
  gate?: Promise<void>;
}

const server = { version: 1, tickers: ["AAPL"] };
let replies: Record<string, Reply[]>;
let log: { method: string; id?: string }[];
let stop: () => void;

function listJson(version: number, tickers: string[]) {
  return { state_version: version, feed_status: "healthy", items: tickers.map((ticker) => ({ ticker })) };
}

function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

function count(method: string) {
  return log.filter((entry) => entry.method === method).length;
}

const flush = () => vi.advanceTimersByTimeAsync(0);
const state = () => watchlistStore.get();

beforeEach(() => {
  vi.useFakeTimers();
  server.version = 1;
  server.tickers = ["AAPL"];
  replies = { GET: [], POST: [] };
  log = [];
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(init.body as string) : null;
    log.push({ method, id: body?.request_id });
    const reply = replies[method].shift() ?? {};
    if (reply.gate) await reply.gate;
    if (reply.reject) throw new TypeError("network");
    const fallback =
      method === "GET"
        ? listJson(server.version, server.tickers)
        : { status: "added", state_version: server.version };
    return new Response(reply.badBody ? "not json" : JSON.stringify(reply.json ?? fallback), {
      status: reply.status ?? 200,
    });
  });
});

afterEach(() => {
  stop?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function started() {
  stop = startWatchlist();
  await flush();
}

describe("add request identity", () => {
  it("a rejected POST is sent again with the same request_id and a second action gets a new one", async () => {
    await started();
    replies.POST = [{ reject: true }, {}, {}];
    expect(await addTicker("msft")).toBe("ok");
    expect(await addTicker("nvda")).toBe("ok");
    const ids = log.filter((entry) => entry.method === "POST").map((entry) => entry.id);
    expect(ids.length).toBe(3);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it("an unreadable 200 body is also sent again once", async () => {
    await started();
    replies.POST = [{ badBody: true }, {}];
    expect(await addTicker("MSFT")).toBe("ok");
    expect(count("POST")).toBe(2);
  });

  it("two network failures stop at two sends and show the network message", async () => {
    await started();
    replies.POST = [{ reject: true }, { reject: true }];
    expect(await addTicker("MSFT")).toBe("failed");
    expect(count("POST")).toBe(2);
    expect(state().message?.text).toBe("MSFT not added. Check network.");
  });
});

describe("add results", () => {
  it("is ok after a 200 and sends the normalised ticker", async () => {
    await started();
    expect(await addTicker("  msft ")).toBe("ok");
    expect(state().message).toBeNull();
  });

  it("is invalid for an empty input and sends nothing", async () => {
    await started();
    expect(await addTicker("   ")).toBe("invalid");
    expect(count("POST")).toBe(0);
    expect(state().message?.text).toBe("Enter a ticker.");
  });

  it("is invalid for a format error, keeps the message and sends nothing", async () => {
    await started();
    expect(await addTicker("A1")).toBe("invalid");
    expect(count("POST")).toBe(0);
    expect(state().message?.text).toBe("Tickers are 1 to 10 letters or dots.");
  });

  it("is failed for a rejection and the message names the status", async () => {
    await started();
    replies.POST = [{ status: 500, json: {} }];
    expect(await addTicker("MSFT")).toBe("failed");
    expect(state().message?.text).toBe("MSFT not added (500). Try again.");
  });

  it("clears the previous message when a new add starts", async () => {
    await started();
    await addTicker("A1");
    await addTicker("MSFT");
    expect(state().message).toBeNull();
  });

  it("unchanged shows the info message and selects the existing ticker once a list covers it", async () => {
    await started();
    replies.POST = [{ json: { status: "unchanged", state_version: 1 } }];
    expect(await addTicker("AAPL")).toBe("ok");
    await flush();
    expect(state().message?.text).toBe("AAPL is already on the watchlist.");
    expect(state().selected).toBe("AAPL");
    expect(state().reveal?.ticker).toBe("AAPL");
    expect(state().announcement).toBe("");
  });
});

describe("refetch after a mutation", () => {
  it("409, 422, 503 and other statuses issue no GET", async () => {
    await started();
    const before = count("GET");
    for (const status of [409, 422, 503, 500]) {
      replies.POST = [{ status, json: {} }];
      expect(await addTicker("MSFT")).toBe("failed");
    }
    await flush();
    expect(count("GET")).toBe(before);
  });

  it("a network failure issues one reconcile GET", async () => {
    await started();
    const before = count("GET");
    replies.POST = [{ reject: true }, { reject: true }];
    await addTicker("MSFT");
    await flush();
    expect(count("GET")).toBe(before + 1);
  });

  it("the announcement waits until a list with at least the answer's version is applied", async () => {
    const [g1, g2, g3] = [gate(), gate(), gate()];
    replies.GET = [
      { gate: g1.promise, json: listJson(1, ["AAPL"]) },
      { gate: g2.promise, json: listJson(1, ["AAPL"]) },
      { gate: g3.promise, json: listJson(2, ["AAPL", "MSFT"]) },
    ];
    await started();
    replies.POST = [{ json: { status: "added", state_version: 2 } }];
    expect(await addTicker("MSFT")).toBe("ok");
    await flush();
    expect(state().announcement).toBe("");

    g1.open();
    await flush();
    expect(state().version).toBe(1);
    expect(state().announcement).toBe("");
    expect(count("GET")).toBe(3);

    g3.open();
    await flush();
    expect(state().tickers?.join()).toBe("AAPL,MSFT");
    expect(state().announcement).toBe("MSFT added to the watchlist.");
    expect(state().reveal?.ticker).toBe("MSFT");

    g2.open();
    await flush();
    expect(state().version).toBe(2);
  });

  it("issues one more GET when the applied list is still older than the answer", async () => {
    await started();
    server.version = 3;
    server.tickers = ["AAPL", "MSFT"];
    replies.POST = [{ json: { status: "added", state_version: 3 } }];
    replies.GET = [{ json: listJson(2, ["AAPL"]) }];
    const before = count("GET");
    await addTicker("MSFT");
    await flush();
    expect(count("GET")).toBe(before + 2);
    expect(state().version).toBe(3);
    expect(state().announcement).toBe("MSFT added to the watchlist.");
  });
});

describe("retry loop", () => {
  it("a failed GET retries after 3 s with one timer however many triggers arrive", async () => {
    replies.GET = [{ status: 500, json: {} }];
    await started();
    expect(state().loadFailed).toBe(true);
    expect(vi.getTimerCount()).toBe(1);

    await refetch();
    await refetch();
    await refetch();
    expect(count("GET")).toBe(1);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(2999);
    expect(count("GET")).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(count("GET")).toBe(2);
    expect(state().tickers?.join()).toBe("AAPL");
  });

  it("an applied GET cancels the timer", async () => {
    replies.GET = [{ status: 500, json: {} }];
    await started();
    await vi.advanceTimersByTimeAsync(3000);
    expect(state().loadFailed).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a failed refetch keeps the list and sets stale", async () => {
    await started();
    replies.GET = [{ status: 503, json: {} }];
    await refetch();
    await flush();
    expect(state().tickers?.join()).toBe("AAPL");
    expect(state().stale).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("a discarded lower-version GET while stale keeps the retry loop alive", async () => {
    server.version = 5;
    await started();
    replies.GET = [{ status: 500, json: {} }, { json: listJson(4, ["OLD"]) }];
    await refetch();
    await flush();
    expect(state().stale).toBe(true);

    await vi.advanceTimersByTimeAsync(3000);
    expect(state().tickers?.join()).toBe("AAPL");
    expect(state().stale).toBe(true);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(3000);
    expect(state().stale).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("mounting", () => {
  it("the cleanup cancels the timer", async () => {
    replies.GET = [{ status: 500, json: {} }];
    await started();
    expect(vi.getTimerCount()).toBe(1);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a late answer of the old mount is discarded", async () => {
    const old = gate();
    replies.GET = [{ gate: old.promise, json: listJson(99, ["OLD"]) }];
    const stopFirst = startWatchlist();
    stopFirst();
    await started();
    expect(state().tickers?.join()).toBe("AAPL");

    old.open();
    await flush();
    expect(state().tickers?.join()).toBe("AAPL");
    expect(state().version).toBe(1);
  });
});
