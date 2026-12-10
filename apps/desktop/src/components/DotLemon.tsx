import type { CSSProperties } from 'react';

interface DotLemonProps {
  size: number;
  dim?: boolean;
  leaf?: boolean;
  className?: string;
}

/** The lemon drawn as a dot grid. Dot spacing grows with the size so it stays legible. */
export function DotLemon({
  size,
  dim = false,
  leaf = true,
  className = '',
}: DotLemonProps) {
  const dot = size < 24 ? 2.4 : size > 120 ? 6 : 4.4;
  const radius = size < 24 ? 0.75 : size > 120 ? 1.7 : 1.25;

  return (
    <span
      aria-hidden="true"
      className={`dot-lemon ${dim ? 'dim' : ''} ${className}`}
      style={
        {
          width: size,
          height: size,
          '--dot': `${String(dot)}px`,
          '--dot-r': `${String(radius)}px`,
        } as CSSProperties
      }
    >
      <i className="fruit" />
      {leaf && <i className="leaf" />}
    </span>
  );
}
