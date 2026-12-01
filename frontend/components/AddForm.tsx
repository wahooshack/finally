"use client";

import { useRef, useState, type FormEvent } from "react";
import { addTicker, clearMessage } from "../lib/watchlist-sync";

const INPUT =
  "h-6 w-32 rounded-sm border border-line bg-bg px-2 text-xs text-text placeholder:text-muted " +
  "focus-visible:-outline-offset-2";
const BUTTON =
  "h-6 w-16 rounded-sm text-xs font-semibold focus-visible:-outline-offset-2 ";

/** Ticker input and Add button for the Watchlist title bar. */
export function AddForm() {
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    const result = await addTicker(value);
    setPending(false);
    if (result === "ok") setValue("");
    input.current?.focus();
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
