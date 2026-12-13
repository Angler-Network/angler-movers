import type { ReactNode } from 'react';

const TONE = {
  breaking: 'border-[#ef5350]/60 text-[#ef5350]',
  important: 'border-[#f5a524]/60 text-[#f5a524]',
  neutral: 'border-app-hairline-strong text-app-ink',
} as const;

/** A small boxed figure at the end of a news row, coloured by the weight of the item. */
export function ScoreBox({
  children,
  tone = 'neutral',
  title,
}: {
  children: ReactNode;
  tone?: keyof typeof TONE;
  title?: string | undefined;
}) {
  return (
    <span
      title={title}
      className={`shrink-0 rounded-sm border px-1 py-[2px] text-[11px] font-semibold leading-none tabular-nums ${TONE[tone]}`}
    >
      {children}
    </span>
  );
}
