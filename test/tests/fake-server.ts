import type { Page } from "@playwright/test";
import type { WatchlistItem } from "../../frontend/lib/types";
import { installFakeStream, quote } from "./fake-stream";

/** One scripted answer: a status and body, an aborted request, or an answer held until `hold` resolves. */
export interface Reply {
  status?: number;
  json?: unknown;
  abort?: boolean;
  hold?: Promise<void>;
}

export interface Call {
  method: string;
  ticker: string | null;
  request_id: string | null;
}

/** A mutable watchlist behind the browser's `/api/watchlist` requests, with scripted answers per method. */
export interface FakeServer {
  tickers: string[];
  version: number;
  calls: Call[];
  /** Answers used once each, in order, before the default behaviour takes over. */
  script: { GET: Reply[]; POST: Reply[]; DELETE: Reply[] };
}

export function count(server: FakeServer, method: string) {
  return server.calls.filter((call) => call.method === method).length;
}

/** A promise and the function that resolves it, to hold an answer. */
export function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

function items(tickers: string[]): WatchlistItem[] {
  return tickers.map((ticker) => quote(ticker));
}

function listBody(server: FakeServer) {
  return { state_version: server.version, feed_status: "healthy", items: items(server.tickers) };
}

/** What the real backend answers when nothing is scripted; mutations change the list and the version. */
function defaultReply(server: FakeServer, method: string, ticker: string | null): Reply {
  if (method === "GET") return { json: listBody(server) };
  if (method === "POST") {
    if (server.tickers.includes(ticker!)) return { json: { status: "unchanged", state_version: server.version } };
    server.tickers.push(ticker!);
    server.version += 1;
    return { json: { status: "added", state_version: server.version } };
  }
  if (!server.tickers.includes(ticker!)) return { status: 404, json: { detail: "not found" } };
  server.tickers = server.tickers.filter((t) => t !== ticker);
  server.version += 1;
  return { json: { status: "removed", state_version: server.version } };
}

/**
 * Install the fake stream and answer every `/api/watchlist` request from a mutable list.
 * Every call is recorded; `server.script` queues one-shot answers. A held GET answers with the
 * list as it was when the request arrived, so a slow answer is an old one.
 */
export async function installFakeServer(
  page: Page,
  tickers: string[],
  version = 1,
): Promise<FakeServer> {
  await installFakeStream(page, items(tickers));
  const server: FakeServer = { tickers: [...tickers], version, calls: [], script: { GET: [], POST: [], DELETE: [] } };

  await page.route("**/api/watchlist**", async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const body = method === "POST" ? request.postDataJSON() : null;
    const ticker = body?.ticker ?? decodeURIComponent(url.pathname.split("/api/watchlist/")[1] ?? "");
    server.calls.push({
      method,
      ticker: ticker || null,
      request_id: body?.request_id ?? url.searchParams.get("request_id"),
    });

    const scripted = server.script[method as keyof FakeServer["script"]].shift();
    const reply: Reply =
      scripted && (scripted.abort || scripted.status !== undefined || scripted.json !== undefined)
        ? scripted
        : defaultReply(server, method, ticker || null);
    if (scripted?.hold) await scripted.hold;
    if (reply.abort) return route.abort();
    return route.fulfill({ status: reply.status ?? 200, json: reply.json });
  });
  return server;
}
