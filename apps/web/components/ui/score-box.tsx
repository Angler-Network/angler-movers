import type { ReactNode } from 'react';

/** Theme colours: the fixed amber of the dark theme reads at 2 to 1 on the white card of the light one. */
const TONE = {
  breaking: 'border-severity-breaking/60 text-severity-breaking',
  important: 'border-severity-important/60 text-severity-important',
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
