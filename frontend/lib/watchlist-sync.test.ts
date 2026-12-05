import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heldStore } from "./market-store";
import {
  addTicker,
  onStateVersion,
  refetch,
  removeTicker,
  restartWatchlist,
  select,
  startWatchlist,
  watchlistStore,
} from "./watchlist-sync";

interface Reply {
  status?: number;
  json?: unknown;
  reject?: boolean;
  badBody?: boolean;
  gate?: Promise<void>;
}

const server = { version: 1, tickers: ["AAPL"] };
let replies: Record<string, Reply[]>;
let log: { method: string; id?: string; url: string }[];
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
  replies = { GET: [], POST: [], DELETE: [] };
  log = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(init.body as string) : null;
    const id = body?.request_id ?? new URL(url, "http://localhost").searchParams.get("request_id") ?? undefined;
    log.push({ method, id, url });
    const reply = replies[method].shift() ?? {};
    if (reply.gate) await reply.gate;
    if (reply.reject) throw new TypeError("network");
    const fallback =
      method === "GET"
        ? listJson(server.version, server.tickers)
        : { status: method === "DELETE" ? "removed" : "added", state_version: server.version };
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

  it("a refetch after the cleanup writes nothing", async () => {
    await started();
    stop();
    replies.GET = [{ json: listJson(5, ["LATE"]) }];
    await refetch();
    expect(state().tickers?.join()).toBe("AAPL");
    expect(state().version).toBe(1);
  });

  it("a mutation answered late by an old mount queues no work in the new one", async () => {
    await started();
    const held = gate();
    replies.POST = [{ gate: held.promise, json: { status: "added", state_version: 9 } }];
    const adding = addTicker("MSFT");
    await flush();
    stop();
    await started();
    held.open();
    await adding;
    await flush();

    server.version = 9;
    server.tickers = ["AAPL", "MSFT"];
    onStateVersion(9);
    await flush();
    expect(state().reveal).toBeNull();
    expect(state().announcement).toBe("Watchlist updated in another tab.");
  });

  it("an old mount's finished request does not release the new mount's hold on a ticker", async () => {
    await started();
    const heldOld = gate();
    replies.POST = [{ gate: heldOld.promise, status: 422, json: { detail: "x" } }];
    const oldAdd = addTicker("MSFT");
    await flush();
    stop();
    await started();
    const heldNew = gate();
    replies.POST = [{ gate: heldNew.promise, json: { status: "added", state_version: 2 } }];
    const newAdd = addTicker("MSFT");
    await flush();
    heldOld.open();
    await oldAdd;

    server.version = 2;
    server.tickers = ["AAPL", "MSFT"];
    onStateVersion(2);
    await flush();
    expect(state().announcement).toBe("");
    heldNew.open();
    await newAdd;
  });

  it("a failed refetch after the cleanup arms no retry timer", async () => {
    await started();
    stop();
    replies.GET = [{ reject: true }];
    await refetch();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(count("GET")).toBe(1);
  });
});

function deletes() {
  return log.filter((entry) => entry.method === "DELETE");
}

describe("remove request identity", () => {
  it("sends DELETE /api/watchlist/{T} with a fresh UUID in the query", async () => {
    await started();
    await removeTicker("AAPL");
    await removeTicker("AAPL");
    const [first, second] = deletes();
    expect(first.url).toMatch(/^\/api\/watchlist\/AAPL\?request_id=[0-9a-f-]{36}$/);
    expect(first.id).not.toBe(second.id);
  });

  it("a rejected DELETE is sent again once with the same request_id", async () => {
    await started();
    replies.DELETE = [{ reject: true }, {}];
    await removeTicker("AAPL");
    const [first, second] = deletes();
    expect(deletes().length).toBe(2);
    expect(second.id).toBe(first.id);
  });

  it("two network failures stop at two sends, show the message and refetch once", async () => {
    await started();
    const before = count("GET");
    replies.DELETE = [{ reject: true }, { reject: true }];
    await removeTicker("AAPL");
    await flush();
    expect(deletes().length).toBe(2);
    expect(state().message?.text).toBe("AAPL not removed. Check network.");
    expect(count("GET")).toBe(before + 1);
  });
});

describe("remove results", () => {
  it("200 refetches and announces only once the list shows the removal", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    const held = gate();
    server.version = 2;
    replies.DELETE = [{ json: { status: "removed", state_version: 2 } }];
    replies.GET = [{ gate: held.promise, json: listJson(2, ["MSFT"]) }];
    await removeTicker("AAPL");
    await flush();
    expect(state().announcement).toBe("");
    expect(state().tickers?.join()).toBe("AAPL,MSFT");

    held.open();
    await flush();
    expect(state().tickers?.join()).toBe("MSFT");
    expect(state().announcement).toBe("AAPL removed from the watchlist.");
    expect(state().message).toBeNull();
  });

  it("404 shows the info message, refetches and announces nothing", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    const before = count("GET");
    replies.DELETE = [{ status: 404, json: {} }];
    replies.GET = [{ json: listJson(1, ["MSFT"]) }];
    await removeTicker("AAPL");
    await flush();
    expect(state().message?.text).toBe("AAPL was already removed.");
    expect(state().message?.tone).toBe("info");
    expect(count("GET")).toBe(before + 1);
    expect(state().tickers?.join()).toBe("MSFT");
    expect(state().announcement).toBe("");
  });

  it.each([409, 422, 503, 500])("%i sets its message and issues no GET", async (status) => {
    await started();
    const before = count("GET");
    replies.DELETE = [{ status, json: {} }];
    await removeTicker("AAPL");
    await flush();
    expect(count("GET")).toBe(before);
    expect(state().message?.text).toMatch(/^AAPL not removed/);
    expect(state().tickers?.join()).toBe("AAPL");
  });

  it("clears the previous message and announcement when a remove starts", async () => {
    await started();
    replies.DELETE = [{ status: 503, json: {} }, {}];
    await removeTicker("AAPL");
    expect(state().message?.text).toBe("AAPL not removed: busy. Try again.");
    await removeTicker("AAPL");
    expect(state().message).toBeNull();
  });
});

describe("selection", () => {
  it("the first applied list selects the first ticker", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    expect(state().selected).toBe("AAPL");
  });

  it("select changes the selection", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    select("MSFT");
    expect(state().selected).toBe("MSFT");
  });

  it("removing the selected ticker falls back to the first listed one", async () => {
    server.tickers = ["AAPL", "MSFT", "TSLA"];
    await started();
    select("MSFT");
    server.version = 2;
    server.tickers = ["AAPL", "TSLA"];
    await removeTicker("MSFT");
    await flush();
    expect(state().selected).toBe("AAPL");
  });

  it("an emptied list has no selection and the next list selects its first ticker", async () => {
    await started();
    server.version = 2;
    server.tickers = [];
    await removeTicker("AAPL");
    await flush();
    expect(state().selected).toBeNull();
    server.version = 3;
    server.tickers = ["AAPL"];
    await refetch();
    await flush();
    expect(state().selected).toBe("AAPL");
  });

  it("a re-added ticker does not take the selection from another one", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    select("MSFT");
    server.version = 2;
    server.tickers = ["MSFT"];
    await removeTicker("AAPL");
    await flush();
    server.version = 3;
    server.tickers = ["MSFT", "AAPL"];
    replies.POST = [{ json: { status: "added", state_version: 3 } }];
    await addTicker("AAPL");
    await flush();
    expect(state().selected).toBe("MSFT");
  });
});

describe("held tickers", () => {
  afterEach(() => heldStore.set([]));

  it("removing a held ticker shows the held message and announcement", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    heldStore.set(["MSFT"]);
    server.version = 2;
    server.tickers = ["AAPL"];
    await removeTicker("MSFT");
    await flush();
    expect(state().tickers?.join()).toBe("AAPL");
    expect(state().message).toEqual({ text: "MSFT removed. You still hold it.", tone: "info", from: "remove" });
    expect(state().announcement).toBe("MSFT removed from the watchlist. You still hold it.");
  });

  it("the selection stays on a held ticker that leaves the watchlist", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    heldStore.set(["MSFT"]);
    select("MSFT");
    server.version = 2;
    server.tickers = ["AAPL"];
    await removeTicker("MSFT");
    await flush();
    expect(state().selected).toBe("MSFT");
  });

  it("a held selected ticker removed in another tab keeps the chart and shows no removed message", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    heldStore.set(["MSFT"]);
    select("MSFT");
    server.version = 2;
    server.tickers = ["AAPL"];
    onStateVersion(2);
    await flush();
    expect(state().selected).toBe("MSFT");
    expect(state().message).toBeNull();
    expect(state().announcement).toBe("Watchlist updated in another tab.");
  });

  it("the chart falls back and announces it when an unlisted selected ticker stops being held", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    heldStore.set(["MSFT"]);
    select("MSFT");
    server.version = 2;
    server.tickers = ["AAPL"];
    await removeTicker("MSFT");
    await flush();
    watchlistStore.set({ ...state(), announcement: "" });
    heldStore.set([]);
    expect(state().selected).toBe("AAPL");
    expect(state().announcement).toBe("Chart switched to AAPL.");
    expect(state().message?.text).toBe("MSFT removed. You still hold it.");
  });

  it("a holding change that keeps the selection announces nothing", async () => {
    server.tickers = ["AAPL"];
    await started();
    heldStore.set(["MSFT"]);
    expect(state().selected).toBe("AAPL");
    expect(state().announcement).toBe("");
  });

  it("the first holding is selected silently when the watchlist is empty", async () => {
    server.tickers = [];
    await started();
    expect(state().selected).toBeNull();
    heldStore.set(["MSFT"]);
    expect(state().selected).toBe("MSFT");
    expect(state().announcement).toBe("");
  });

  it("the cleanup stops listening to holding changes", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    heldStore.set(["MSFT"]);
    select("MSFT");
    server.version = 2;
    server.tickers = ["AAPL"];
    await removeTicker("MSFT");
    await flush();
    stop();
    heldStore.set([]);
    expect(state().selected).toBe("MSFT");
  });
});

describe("changes from another tab", () => {
  it("nothing is refetched while no list is applied, and a lower or equal version does nothing", async () => {
    const first = gate();
    replies.GET = [{ gate: first.promise }];
    stop = startWatchlist();
    await flush();
    onStateVersion(5);
    await flush();
    expect(count("GET")).toBe(1);

    first.open();
    await flush();
    expect(state().version).toBe(1);
    const before = count("GET");
    onStateVersion(1);
    onStateVersion(0);
    await flush();
    expect(count("GET")).toBe(before);
  });

  it("a version seen while the first load runs makes one more GET after an older list was applied", async () => {
    const first = gate();
    replies.GET = [{ gate: first.promise, json: listJson(2, ["AAPL"]) }];
    stop = startWatchlist();
    await flush();
    server.version = 3;
    server.tickers = ["AAPL", "MSFT"];
    onStateVersion(3);
    first.open();
    await flush();
    expect(count("GET")).toBe(2);
    expect(state().version).toBe(3);
    expect(state().tickers?.join()).toBe("AAPL,MSFT");
  });

  it("a seen version the server never reaches costs one more GET, not a loop", async () => {
    await started();
    const stuck = gate();
    server.version = 1;
    replies.GET = [{}, { gate: stuck.promise }];
    const before = count("GET");
    onStateVersion(5);
    await flush();
    expect(count("GET")).toBe(before + 1);
    expect(state().version).toBe(1);
  });

  it("a higher version refetches once and is not a loop", async () => {
    await started();
    server.version = 5;
    server.tickers = ["AAPL", "MSFT"];
    const before = count("GET");
    onStateVersion(5);
    await flush();
    expect(count("GET")).toBe(before + 1);
    onStateVersion(5);
    await flush();
    expect(count("GET")).toBe(before + 1);
    expect(state().version).toBe(5);
  });

  it("an added ticker is announced, and the message, selection and rows stay", async () => {
    await started();
    await addTicker("A1");
    server.version = 2;
    server.tickers = ["AAPL", "MSFT"];
    onStateVersion(2);
    await flush();
    expect(state().tickers?.join()).toBe("AAPL,MSFT");
    expect(state().announcement).toBe("Watchlist updated in another tab.");
    expect(state().message?.text).toBe("Tickers are 1 to 10 letters or dots.");
    expect(state().selected).toBe("AAPL");
    expect(state().reveal).toBeNull();
  });

  it("the selected ticker removed elsewhere falls back, sets the info message and its announcement", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    select("MSFT");
    server.version = 2;
    server.tickers = ["AAPL"];
    onStateVersion(2);
    await flush();
    expect(state().selected).toBe("AAPL");
    expect(state().message).toEqual({ text: "MSFT was removed in another tab.", tone: "info", from: "sync" });
    expect(state().announcement).toBe("MSFT was removed from the watchlist in another tab.");
  });

  it("an unselected ticker removed elsewhere keeps the selection and the message", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    select("AAPL");
    server.version = 2;
    server.tickers = ["AAPL"];
    onStateVersion(2);
    await flush();
    expect(state().selected).toBe("AAPL");
    expect(state().message).toBeNull();
    expect(state().announcement).toBe("Watchlist updated in another tab.");
  });

  it("a feed_status that overtakes the POST answer is not announced as another tab's change", async () => {
    await started();
    const held = gate();
    replies.POST = [{ gate: held.promise, json: { status: "added", state_version: 2 } }];
    const sending = addTicker("MSFT");
    await flush();
    server.version = 2;
    server.tickers = ["AAPL", "MSFT"];
    onStateVersion(2);
    await flush();
    expect(state().tickers?.join()).toBe("AAPL,MSFT");
    expect(state().announcement).toBe("");

    held.open();
    await sending;
    await flush();
    expect(state().announcement).toBe("MSFT added to the watchlist.");
  });

  it("a ticker with a pending entry is own even when a feed_status list is applied first", async () => {
    await started();
    const held = gate();
    replies.POST = [{ json: { status: "added", state_version: 2 } }];
    replies.GET = [{ gate: held.promise, json: listJson(2, ["AAPL", "MSFT"]) }];
    await addTicker("MSFT");
    await flush();
    server.version = 2;
    server.tickers = ["AAPL", "MSFT"];
    onStateVersion(2);
    await flush();
    expect(state().announcement).toBe("MSFT added to the watchlist.");
  });

  it("an event during a running retry loop folds into it", async () => {
    await started();
    replies.GET = [{ status: 500, json: {} }];
    await refetch();
    await flush();
    expect(state().stale).toBe(true);
    const before = count("GET");
    onStateVersion(9);
    await flush();
    expect(count("GET")).toBe(before);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("the first list after a restart announces nothing, whatever differs", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    server.tickers = ["AAPL"];
    restartWatchlist();
    await flush();
    expect(state().tickers?.join()).toBe("AAPL");
    expect(state().announcement).toBe("");
    expect(state().message).toBeNull();
  });
});

describe("restart", () => {
  const never = () => gate().promise;

  it("clears the message and the pending list, keeps tickers, selection and stale, and issues one GET", async () => {
    server.tickers = ["AAPL", "MSFT"];
    await started();
    select("MSFT");
    replies.GET = [{ status: 500, json: {} }];
    await refetch();
    await flush();
    await addTicker("A1");
    expect(state().message?.text).toBe("Tickers are 1 to 10 letters or dots.");
    const generation = state().generation;
    const before = count("GET");

    restartWatchlist();

    expect(state().message).toBeNull();
    expect(state().version).toBeNull();
    expect(state().generation).toBe(generation + 1);
    expect(state().tickers?.join()).toBe("AAPL,MSFT");
    expect(state().selected).toBe("MSFT");
    expect(state().stale).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(count("GET")).toBe(before + 1);

    await flush();
    expect(state().version).toBe(1);
    expect(state().stale).toBe(false);
    expect(state().selected).toBe("MSFT");
  });

  it("drops deferred work of the old generation: nothing is announced for a pending add", async () => {
    await started();
    const held = gate();
    replies.POST = [{ json: { status: "added", state_version: 2 } }];
    replies.GET = [{ gate: held.promise, json: listJson(2, ["AAPL", "MSFT"]) }];
    await addTicker("MSFT");
    await flush();

    server.version = 1;
    restartWatchlist();
    await flush();
    held.open();
    await flush();

    expect(state().announcement).toBe("");
    expect(state().reveal).toBeNull();
    expect(state().tickers?.join()).toBe("AAPL");
    expect(state().version).toBe(1);
  });

  it("an answer issued before the restart is discarded whatever its version, and the first new answer is applied", async () => {
    await started();
    const held = gate();
    replies.GET = [{ gate: held.promise, json: listJson(99, ["OLD"]) }];
    void refetch();
    await flush();

    server.version = 1;
    restartWatchlist();
    await flush();
    expect(state().version).toBe(1);
    held.open();
    await flush();

    expect(state().tickers?.join()).toBe("AAPL");
    expect(state().version).toBe(1);
  });

  it("a failure issued before the restart is discarded and sets no stale", async () => {
    await started();
    const held = gate();
    replies.GET = [{ gate: held.promise, status: 500, json: {} }];
    void refetch();
    await flush();

    restartWatchlist();
    await flush();
    held.open();
    await flush();

    expect(state().stale).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a failing GET after the restart keeps the rows, sets stale and retries every 3 s", async () => {
    await started();
    replies.GET = [{ status: 500, json: {} }, { status: 500, json: {} }];
    restartWatchlist();
    await flush();
    expect(state().stale).toBe(true);
    expect(state().tickers?.join()).toBe("AAPL");
    expect(state().version).toBeNull();

    await vi.advanceTimersByTimeAsync(3000);
    expect(state().stale).toBe(true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(state().stale).toBe(false);
    expect(state().version).toBe(1);
  });

  it("an add answered after the restart with an old, higher version only refetches and does not loop", async () => {
    await started();
    const held = gate();
    replies.POST = [{ gate: held.promise, json: { status: "added", state_version: 9 } }];
    const sending = addTicker("MSFT");
    await flush();

    server.version = 1;
    restartWatchlist();
    await flush();
    replies.GET = [{}, { gate: never() }];
    const before = count("GET");
    held.open();
    expect(await sending).toBe("ok");
    await flush();

    expect(count("GET")).toBe(before + 1);
    expect(state().version).toBe(1);
    expect(state().announcement).toBe("");
    expect(state().reveal).toBeNull();
  });

  it("a remove answered after the restart with an old, higher version only refetches and does not loop", async () => {
    await started();
    const held = gate();
    replies.DELETE = [{ gate: held.promise, json: { status: "removed", state_version: 9 } }];
    const sending = removeTicker("AAPL");
    await flush();

    server.version = 1;
    restartWatchlist();
    await flush();
    replies.GET = [{}, { gate: never() }];
    const before = count("GET");
    held.open();
    await sending;
    await flush();

    expect(count("GET")).toBe(before + 1);
    expect(state().version).toBe(1);
    expect(state().announcement).toBe("");
  });

  it("a lower state_version after the restart is applied once and does not start a GET loop", async () => {
    await started();
    server.version = 6;
    server.tickers = ["AAPL", "MSFT"];
    replies.POST = [{ json: { status: "added", state_version: 6 } }];
    await addTicker("MSFT");
    await flush();
    expect(state().version).toBe(6);

    server.version = 1;
    server.tickers = ["AAPL"];
    replies.GET = [{}, { gate: never() }];
    const before = count("GET");
    restartWatchlist();
    await flush();

    expect(count("GET")).toBe(before + 1);
    expect(state().version).toBe(1);
    expect(state().tickers?.join()).toBe("AAPL");
  });
});
