import { bound, counterState, isRunning, nextStep, type SendOutcome } from "./chat-state";
import { createStore } from "./market-store";
import { refetchPortfolio } from "./portfolio-sync";
import { refetchTrades } from "./trades-sync";
import type { ChatHistory, ChatMessage, ChatResponse } from "./types";
import { refetch as refetchWatchlist } from "./watchlist-sync";

const API = "/api/chat";
const POLL_MS = 2000;
const NETWORK_ERROR = "Could not reach the server. Try again.";

export interface ChatState {
  /** The conversation as last loaded; null before the first load. */
  messages: ChatMessage[] | null;
  /** The text of the request in flight from this tab, shown until the reply arrives. */
  sending: string | null;
  error: string | null;
  draft: string;
}

export const chatStore = createStore<ChatState>({ messages: null, sending: null, error: null, draft: "" });

let active: object | null = null;
let pollTimer: ReturnType<typeof setTimeout> | undefined;

function update(patch: Partial<ChatState>) {
  chatStore.set({ ...chatStore.get(), ...patch });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** GET the conversation; while its last reply is still running (a reload mid-request), poll again. */
async function load(): Promise<void> {
  const mount = active;
  let body: ChatHistory | null = null;
  try {
    const response = await fetch(API);
    if (response.ok) body = await response.json();
  } catch {
    body = null;
  }
  if (mount === null || mount !== active || body === null) return;
  const messages = bound(body.messages);
  update({ messages });
  clearTimeout(pollTimer);
  if (isRunning(messages) && chatStore.get().sending === null) pollTimer = setTimeout(() => void load(), POLL_MS);
}

/** First load; returns the cleanup that stops polling and drops answers still in flight. */
export function startChat(): () => void {
  const mount = {};
  active = mount;
  void load();
  return () => {
    if (active === mount) active = null;
    clearTimeout(pollTimer);
  };
}

export function setDraft(draft: string): void {
  update({ draft, error: null });
}

/** One POST; a rejected fetch or unreadable body is sent once more with the same ID. */
async function post(id: string, message: string): Promise<{ outcome: SendOutcome; body?: ChatResponse }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id: id, message }),
      });
      const body = await response.json();
      return { outcome: { kind: "response", status: response.status, detail: body.detail }, body };
    } catch {
      // fall through to the one retry
    }
  }
  return { outcome: { kind: "network" } };
}

/**
 * Send the draft once: one request ID for this send, resent while the server says it is still running.
 * Nothing is sent while a request is in flight, the conversation is still running, or the draft is
 * empty or over the limit.
 */
export async function sendChat(): Promise<void> {
  const { sending, draft, messages } = chatStore.get();
  const { empty, over } = counterState(draft);
  if (sending !== null || empty || over || (messages !== null && isRunning(messages))) return;
  update({ sending: draft, draft: "", error: null });
  const id = crypto.randomUUID();
  let reply = await post(id, draft);
  while (nextStep(reply.outcome) === "wait") {
    await sleep(POLL_MS);
    reply = await post(id, draft);
  }
  if (nextStep(reply.outcome) === "error") {
    const detail = reply.outcome.kind === "network" ? NETWORK_ERROR : (reply.outcome.detail ?? NETWORK_ERROR);
    update({ sending: null, draft, error: detail });
    void load();
    return;
  }
  update({ sending: null });
  await load();
  if ((reply.body?.actions.length ?? 0) > 0) {
    void refetchPortfolio();
    void refetchWatchlist();
    void refetchTrades();
  }
}
