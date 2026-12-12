import type { ReactNode } from 'react';

/** A pill takes the colour of its meaning: up buy or whole, down sell, warn unusual or paused, muted meta. */
const TONES = {
  neutral: 'border-app-hairline-strong text-app-ink',
  muted: 'border-app-hairline-strong text-app-muted',
  up: 'border-app-up text-app-up',
  down: 'border-app-down text-app-down',
  warn: 'border-app-warn text-app-warn',
} as const;

export type BadgeTone = keyof typeof TONES;

/** The pill of a badge, for an element that is not a span (a link that looks like a badge). */
export const pillClass = (tone: BadgeTone) =>
  `whitespace-nowrap rounded-full border px-2 text-label ${TONES[tone]}`;

export function Badge({
  tone = 'muted',
  className = '',
  title,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span title={title} className={`${pillClass(tone)} py-0.5 ${className}`.trimEnd()}>
      {children}
    </span>
  );
}
