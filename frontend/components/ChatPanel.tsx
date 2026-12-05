"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { counterState, isRunning, MAX_CHARS, STARTER_PROMPTS } from "../lib/chat-state";
import { chatStore, sendChat, setDraft, startChat } from "../lib/chat-sync";
import { useStore } from "../lib/market-store";
import { ChatMessageItem, Thinking, UserBubble } from "./ChatMessageItem";

const TITLE = "text-xs font-semibold uppercase tracking-[0.08em] text-muted";
const DRAWER_OPEN = "fixed top-12 right-2 bottom-2 z-30 flex w-[320px] rounded-sm border border-line shadow-lg";

/** Starter prompts for an empty conversation; choosing one fills the input without sending. */
function Starters({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-muted">Try one of these</p>
      {STARTER_PROMPTS.map((prompt) => (
        <button
          key={prompt}
          type="button"
          onClick={() => onPick(prompt)}
          className="rounded-sm border border-line px-2 py-1 text-left text-xs hover:bg-raised"
        >
          {prompt}
        </button>
      ))}
    </div>
  );
}

/** The scrolling conversation: stored messages, then the request in flight from this tab. */
function Conversation({ onPick }: { onPick: (text: string) => void }) {
  const state = useStore(chatStore, (s) => s);
  const end = useRef<HTMLDivElement>(null);
  const count = state.messages?.length ?? 0;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [count, state.sending]);
  return (
    <div role="log" aria-label="Conversation" aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
      {state.messages === null && <p className="text-xs text-muted">Loading chat</p>}
      {state.messages?.length === 0 && state.sending === null && <Starters onPick={onPick} />}
      {state.messages?.map((message) => <ChatMessageItem key={message.id} message={message} />)}
      {state.sending !== null && (
        <>
          <UserBubble text={state.sending} />
          <Thinking />
        </>
      )}
      <div ref={end} />
    </div>
  );
}

/** Message box, counter and Send. Enter sends, Shift+Enter adds a newline. */
function Composer({ input }: { input: React.RefObject<HTMLTextAreaElement | null> }) {
  const draft = useStore(chatStore, (s) => s.draft);
  const error = useStore(chatStore, (s) => s.error);
  const busy = useStore(chatStore, (s) => s.sending !== null || (s.messages !== null && isRunning(s.messages)));
  const { count, over, empty } = counterState(draft);
  const disabled = busy || over || empty;

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendChat();
    }
  }

  return (
    <div className="shrink-0 border-t border-line-subtle p-2">
      <textarea
        ref={input}
        aria-label="Message"
        rows={3}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        className="w-full resize-none rounded-sm border border-line bg-bg px-2 py-1 text-sm"
      />
      <div className="mt-1 flex items-center gap-2">
        <span data-testid="chat-counter" className={`text-xs ${over ? "text-down" : "text-muted"}`}>
          {count} / {MAX_CHARS}
        </span>
        <span aria-live="polite" className="text-xs text-down">
          {over ? `Message is over ${MAX_CHARS} characters` : ""}
        </span>
        <button
          type="button"
          aria-label="Send message"
          disabled={disabled}
          onClick={() => void sendChat()}
          className="ml-auto h-8 rounded-sm bg-submit px-3 text-sm text-text disabled:opacity-40"
        >
          Send
        </button>
      </div>
      <p role="alert" className="min-h-4 text-xs text-down">
        {error ?? ""}
      </p>
    </div>
  );
}

/**
 * AI chat (D-01, D-04): a 320px column at full size; below it a 40px rail whose button opens the chat
 * as an overlay on the right. Escape closes the overlay and returns focus to the rail button.
 */
export function ChatPanel() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => startChat(), []);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    toggle.current?.focus();
  }

  function pick(text: string) {
    setDraft(text);
    input.current?.focus();
  }

  return (
    <section aria-label="AI Chat" className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-sm border border-line bg-panel">
      <div className="flex flex-1 flex-col items-center gap-2 py-2 full:h-7 full:flex-none full:flex-row full:border-b full:border-line-subtle full:px-2 full:py-0">
        <h2 className={`${TITLE} [writing-mode:vertical-rl] full:[writing-mode:horizontal-tb]`}>AI Chat</h2>
        <button
          ref={toggle}
          type="button"
          aria-expanded={open}
          aria-controls="chat-drawer"
          onClick={() => (open ? close() : setOpen(true))}
          className="h-8 w-8 rounded-sm border border-line text-xs text-muted full:hidden"
        >
          <span aria-hidden="true">{open ? ">" : "<"}</span>
          <span className="sr-only">{open ? "Close chat" : "Open chat"}</span>
        </button>
      </div>
      <div
        id="chat-drawer"
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) close();
        }}
        className={`${open ? DRAWER_OPEN : "hidden"} min-h-0 flex-col bg-panel full:static full:flex full:flex-1 full:w-auto full:rounded-none full:border-0 full:shadow-none`}
      >
        <Conversation onPick={pick} />
        <Composer input={input} />
      </div>
    </section>
  );
}
