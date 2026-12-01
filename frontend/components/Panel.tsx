import type { ReactNode } from "react";

interface PanelProps {
  title: string;
  id: string;
  className?: string;
  /** Show the title vertically in a narrow rail below the full layout size (AI Chat only). */
  rail?: boolean;
  /** Controls right-aligned in the title bar. */
  actions?: ReactNode;
  children: ReactNode;
}

const BAR = "flex shrink-0 items-center border-b border-line-subtle h-7 px-2";
const RAIL_BAR =
  "flex shrink-0 flex-1 items-start justify-center px-0 py-2 [writing-mode:vertical-rl] " +
  "full:flex-none full:h-7 full:items-center full:justify-start full:border-b " +
  "full:border-line-subtle full:px-2 full:py-0 full:[writing-mode:horizontal-tb]";

/** Framed panel: 28px title bar with an h2, body fills the rest. */
export function Panel({ title, id, className = "", rail = false, actions, children }: PanelProps) {
  const titleId = `panel-${id}-title`;
  return (
    <section
      aria-labelledby={titleId}
      className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-sm border border-line bg-panel ${className}`}
    >
      <div className={rail ? RAIL_BAR : BAR}>
        <h2 id={titleId} className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
          {title}
        </h2>
        {actions ? <div className="ml-auto">{actions}</div> : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}
