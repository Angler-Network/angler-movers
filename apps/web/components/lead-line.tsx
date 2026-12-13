import { type Lead, leadEnd, utcSeconds } from '@/src/note-lead';
import { span } from '@/src/span';

/** `Detected 8 Dec 2026, 11:06:52 UTC; note published 11:07:08 UTC, 16 s later.` */
export function LeadLine({
  lead,
  from,
  to,
  className = '',
}: {
  lead: Lead;
  from: string;
  to: string;
  className?: string;
}) {
  return (
    <p className={`tabular-nums ${className}`}>
      {from} <time dateTime={lead.from}>{utcSeconds(lead.from)}</time>; {to}{' '}
      <time dateTime={lead.to}>{leadEnd(lead)}</time>,{' '}
      <span className="font-medium text-app-ink">{span(lead.ms)}</span> later.
    </p>
  );
}
