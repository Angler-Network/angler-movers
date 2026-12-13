import type { ReactNode } from 'react';
import { SURFACE } from '@/components/card';
import { formatTime } from '@/src/core';
import type { Span } from '@/src/recorded-run';
import { span } from '@/src/span';

/** `8 Dec 2026, 11:06:52 UTC`: the steps of one run are seconds apart. */
export function utcSeconds(iso: string): string {
  const seconds = String(new Date(iso).getUTCSeconds()).padStart(2, '0');
  return formatTime(iso).replace(/ UTC$/, `:${seconds} UTC`);
}

/** When a step started and, when it took time, how long. */
export function spanText({ startedAt, endedAt }: Span): string {
  const took = endedAt ? Date.parse(endedAt) - Date.parse(startedAt) : 0;
  return took > 0 ? `${utcSeconds(startedAt)}, took ${span(took)}` : utcSeconds(startedAt);
}

/** A list of facts: a faint name and its value, side by side. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
      {rows.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-app-muted">{name}</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One step of a recorded run: a numbered card with its title, its time and what it did. */
export function RunStepCard({
  index,
  title,
  at,
  children,
}: {
  index: number;
  title: string;
  at: string;
  children: ReactNode;
}) {
  const id = `step-${index}`;
  return (
    <li aria-labelledby={id} className={`${SURFACE} overflow-hidden`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b border-app-hairline px-4 py-3">
        <h2 id={id} className="flex items-baseline gap-2 text-[14px] font-semibold text-app-ink">
          <span className="text-app-faint">{index}.</span> {title}
        </h2>
        <p className="text-label text-app-muted">{at}</p>
      </div>
      <div className="space-y-3 px-card-x py-card-y text-body">{children}</div>
    </li>
  );
}
