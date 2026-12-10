import type { ReactNode } from 'react';

/** Uppercase mono heading led by a boxed index, e.g. [01] STUDIO. */
export function SectionLabel({
  index,
  className = '',
  children,
}: {
  index: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <h2 className={`label ${className}`}>
      <span className="label-index">{index}</span>
      {children}
    </h2>
  );
}

/** Dotted two-digit step number, e.g. 01. */
export function StepNumber({ n }: { n: number }) {
  return (
    <span className="dots w-5 shrink-0 text-[16px] leading-none text-accent">
      {String(n).padStart(2, '0')}
    </span>
  );
}

/** One row of a numbered how-to list. */
export function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 py-3">
      <StepNumber n={n} />
      <p className="text-[12.5px] leading-snug text-ink-2">{children}</p>
    </li>
  );
}

/** The /pair command as people type it in chat. */
export function PairCommand() {
  return (
    <code className="bg-tile-2 px-1.5 py-px text-[11px] font-semibold text-ink">
      /pair
    </code>
  );
}
