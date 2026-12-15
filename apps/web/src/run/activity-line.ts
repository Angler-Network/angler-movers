import type { ActivityReport } from '@angler-movers/core';
import { formatCount as count, plural } from '../core.ts';
import { ageOf } from '../lib/format/age.ts';

/**
 * What the Who knew watcher did, in one sentence a visitor can check against the list: when it last
 * wrote a note, and what became of the coin tags it read in the last hours. The tags break down
 * into the ones kept and the ones skipped, and those parts add up to the tags read. The notes are
 * their own count: the backfill writes notes on earlier news, so they are no part of the tags.
 */
export function whoKnewLine(activity: ActivityReport, now: number = Date.now()): string {
  const last = activity.lastNoteAt
    ? `last note ${ageOf(activity.lastNoteAt, now)}`
    : 'no note written yet';
  const window = `Last ${activity.hours} h`;
  const tags =
    activity.tags === 0
      ? 'no coin tag read.'
      : `${count(activity.tags)} coin ${plural(activity.tags, 'tag')} read (a news item tagged with two coins counts twice): ${[
          `${count(activity.events)} kept as news about a Solana token`,
          ...activity.skipped.map(({ reason, count: n }) => `${count(n)} ${reason}`),
        ].join(', ')}.`;
  const notes =
    activity.notes === 0 && activity.tags === 0
      ? ''
      : ` ${count(activity.notes)} ${plural(activity.notes, 'note')} written in that time, live or by the backfill of earlier news.`;
  return `Who knew: ${last}. ${window}: ${tags}${notes}`;
}
