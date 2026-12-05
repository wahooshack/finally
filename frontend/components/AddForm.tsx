"use client";

import { useRef, useState, type FormEvent } from "react";
import { useStore } from "../lib/market-store";
import { addTicker, clearMessage, watchlistStore } from "../lib/watchlist-sync";

const INPUT =
  "focus-inset h-6 w-32 rounded-sm border border-line bg-bg px-2 text-xs text-text placeholder:text-muted";
const BUTTON = "focus-inset h-6 w-16 rounded-sm text-xs font-semibold ";

/** Ticker input and Add button for the Watchlist title bar. */
export function AddForm() {
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const invalid = useStore(watchlistStore, (s) => s.message?.from === "add");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    const result = await addTicker(value);
    setPending(false);
    if (result === "ok") setValue("");
    input.current?.focus();
    if (result === "invalid") input.current?.select();
  }

  return (
    <form
      noValidate
      data-testid="watchlist-add-form"
      aria-busy={pending}
      onSubmit={submit}
      className="flex items-center gap-1"
    >
      <input
        ref={input}
        data-testid="watchlist-add-input"
        type="text"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        aria-label="Ticker to add"
        aria-invalid={invalid}
        aria-describedby={invalid ? "watchlist-message" : undefined}
        placeholder="Add ticker"
        value={value}
        readOnly={pending}
        onChange={(event) => {
          clearMessage();
          setValue(event.target.value.toUpperCase());
        }}
        className={INPUT}
      />
      <button
        type="submit"
        data-testid="watchlist-add-button"
        aria-disabled={pending}
        className={BUTTON + (pending ? "bg-raised text-muted" : "bg-submit text-text")}
      >
        {pending ? "Adding" : "Add"}
      </button>
    </form>
  );
}
