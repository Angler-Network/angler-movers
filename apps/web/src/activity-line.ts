import type { ActivityReport } from '@angler-movers/core';
import { ageOf } from './age.ts';
import { plural } from './core.ts';

const count = (n: number) => n.toLocaleString('en-US');

/**
 * What the Who knew watcher did, in one sentence a visitor can check against the list: when it last
 * wrote a note, and what became of the news tags it read in the last hours. Without it a quiet
 * list reads as a fault.
 */
export function whoKnewLine(activity: ActivityReport, now: number = Date.now()): string {
  const last = activity.lastNoteAt
    ? `last note ${ageOf(activity.lastNoteAt, now)}`
    : 'no note written yet';
  const window = `Last ${activity.hours} h`;
  if (activity.tags === 0) return `Who knew: ${last}. ${window}: no news tag read.`;
  const skipped = activity.skipped.map(({ reason, count: n }) => `${count(n)} ${reason}`);
  const parts = [
    `${count(activity.tags)} news ${plural(activity.tags, 'tag')} read`,
    `${count(activity.notes)} ${plural(activity.notes, 'note')} written`,
    ...skipped,
  ];
  return `Who knew: ${last}. ${window}: ${parts.join(', ')}.`;
}
