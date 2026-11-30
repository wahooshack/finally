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

/** 40px header: wordmark, Total and Cash slots, and room for the status segments of plan 01-09. */
export function Header() {
  return (
    <header className="flex h-10 items-center gap-4 overflow-hidden rounded-sm border border-line bg-panel px-2">
      <div className="text-xl font-semibold leading-[1.2] whitespace-nowrap">
        Fin<span className="text-accent">Ally</span>
      </div>
      <Slot label="Total" testId="header-total" hint="Total value not available yet" />
      <Slot label="Cash" testId="header-cash" hint="Cash not available yet" />
      <div className="flex-1" />
    </header>
  );
}
