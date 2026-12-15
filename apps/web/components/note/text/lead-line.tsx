import { span } from '@/src/lib/format/span.ts';
import { detectToNote, type Lead, leadEnd, utcSeconds } from '@/src/notes/view/note-lead.ts';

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

const DEMO_LEAD_TEXT =
  'Time from detection to note: not recorded. A demo note replays a recorded detection.';

/** The time from the detection of a move to its note, or why a demo note shows none. */
export function DetectToNoteLine({
  note,
  asked = false,
  className = '',
}: {
  note: Parameters<typeof detectToNote>[0];
  /** A note asked for on demand starts at the question, not at a detection. */
  asked?: boolean;
  className?: string;
}) {
  if (note.demo) return <p className={className}>{DEMO_LEAD_TEXT}</p>;
  const lead = detectToNote(note);
  return (
    lead && (
      <LeadLine
        lead={lead}
        from={asked ? 'Asked' : 'Detected'}
        to="note published"
        className={className}
      />
    )
  );
}
