import type { Note, WhoKnewNote } from '@angler-movers/core';
import { formatTime } from '../../core.ts';
import { span } from '../../lib/format/span.ts';

/** Two stored instants of a note, the trigger and the note, and the time between them. */
export interface Lead {
  from: string;
  to: string;
  ms: number;
}

/**
 * The time from `from` to `to`, or null when either is missing or unreadable or `to` is not after
 * `from`. Equal instants measure nothing: a note read back from a recorded fixture holds no write
 * time and copies its detection time. An end before its start is clock skew.
 */
export function leadOf(from: string | undefined, to: string | undefined): Lead | null {
  if (from === undefined || to === undefined) return null;
  const ms = Date.parse(to) - Date.parse(from);
  return Number.isFinite(ms) && ms > 0 ? { from, to, ms } : null;
}

/**
 * From the detection of the move to the note. Null for a demo note: it replays a recorded detection,
 * so its detection time is the recording's and its write time is the replay's.
 */
export const detectToNote = (note: {
  move: Pick<Note['move'], 'detectedAt'>;
  createdAt: string;
  demo: boolean;
}): Lead | null => (note.demo ? null : leadOf(note.move.detectedAt, note.createdAt));

/** From the time Angler ingested the news to the note; null when the note stores no ingest time, and for a demo note. */
export const newsSeenToNote = (note: {
  news: Pick<WhoKnewNote['news'], 'ingestedAt'>;
  createdAt: string;
  demo: boolean;
}): Lead | null => (note.demo ? null : leadOf(note.news.ingestedAt, note.createdAt));

/** `8 Dec 2026, 11:06:52 UTC`: the steps of one run are seconds apart. */
export function utcSeconds(iso: string): string {
  const seconds = String(new Date(iso).getUTCSeconds()).padStart(2, '0');
  return formatTime(iso).replace(/ UTC$/, `:${seconds} UTC`);
}

/** The end of a lead: its clock alone when it falls on the day of the start, else with its day. */
export function leadEnd({ from, to }: Pick<Lead, 'from' | 'to'>): string {
  const end = utcSeconds(to);
  const day = (iso: string) => new Date(iso).toISOString().slice(0, 10);
  return day(from) === day(to) ? end.slice(end.indexOf(', ') + 2) : end;
}

/**
 * When a step started and, when it took a second or more, how long: a step read back from a note
 * shares its read time with the next one, and "took 0 s" would claim a duration nothing measured.
 */
export function spanText({
  startedAt,
  endedAt,
}: {
  startedAt: string;
  endedAt?: string | undefined;
}): string {
  const took = endedAt ? Date.parse(endedAt) - Date.parse(startedAt) : 0;
  const length = span(took);
  return took > 0 && length !== span(0)
    ? `${utcSeconds(startedAt)}, took ${length}`
    : utcSeconds(startedAt);
}
