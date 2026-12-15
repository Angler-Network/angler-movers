import type { ReactNode } from 'react';
import type { BadgeTone } from '@/src/lib/format/badge-tone.ts';

/**
 * A badge is tinted with the colour of its meaning: up a buy or a rise, down a sell or a fall, warn unusual or
 * paused, ok and danger a result that is not a price (a call that hit or missed), muted meta.
 */
const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-app-chip text-app-ink',
  muted: 'bg-app-chip text-app-muted',
  up: 'bg-app-up/15 text-app-up',
  down: 'bg-app-down/15 text-app-down',
  warn: 'bg-app-warn/15 text-app-warn',
  ok: 'bg-app-accent/15 text-app-ink',
  danger: 'bg-app-danger/15 text-app-danger',
};

/** The pill of a badge, for an element that is not a span (a link that looks like a badge). */
export const pillClass = (tone: BadgeTone) =>
  `whitespace-nowrap rounded-chip px-2 text-label font-medium ${TONES[tone]}`;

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
