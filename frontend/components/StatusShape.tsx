const SHAPES = {
  circle: <circle cx="4" cy="4" r="4" />,
  half: (
    <>
      <circle cx="4" cy="4" r="3.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M4 0 A4 4 0 0 1 4 8 Z" />
    </>
  ),
  ring: <circle cx="4" cy="4" r="3.25" fill="none" stroke="currentColor" strokeWidth="1.5" />,
  diamond: <path d="M4 0 L8 4 L4 8 L0 4 Z" />,
  cross: <path d="M1 1 L7 7 M7 1 L1 7" fill="none" stroke="currentColor" strokeWidth="1.5" />,
  up: <path d="M4 0.5 L8 7.5 H0 Z" />,
  down: <path d="M0 0.5 H8 L4 7.5 Z" />,
};

export type Shape = keyof typeof SHAPES;

/** An 8px status or tick shape; the adjacent text carries the meaning, so it is always hidden from assistive technology. */
export function StatusShape({ shape, className = "" }: { shape: Shape; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      width="8"
      height="8"
      viewBox="0 0 8 8"
      fill="currentColor"
      className={`shrink-0 ${className}`}
    >
      {SHAPES[shape]}
    </svg>
  );
}
