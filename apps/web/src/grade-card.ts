import type { GradeProgress, GradeSummary } from '@angler-movers/core';
import { plural } from './core.ts';

const percent = (share: number) => `${Math.round(share * 100)}%`;

/**
 * Says which notes the hit rate counts. The rate covers every stored grade, also the grades of
 * earlier note versions whose text is hidden; the progress line below it covers this version only.
 */
export function populationLine(
  summary: Pick<GradeSummary, 'graded'>,
  progress: Pick<GradeProgress, 'notes' | 'graded'>,
): string {
  const all = `${summary.graded} graded ${plural(summary.graded, 'note')}`;
  if (progress.notes === 0 || progress.graded === summary.graded) return `${all}.`;
  return `${progress.graded} ${plural(progress.graded, 'note')} of this version graded, ${summary.graded} including earlier versions.`;
}

/** The share of notes whose size band was right: shown only from the number of graded notes that the hit rate also needs. */
export function bandLine(
  summary: Pick<GradeSummary, 'graded' | 'bandRate'>,
  minRated: number,
): string | undefined {
  if (summary.bandRate === null || summary.graded < minRated) return undefined;
  return `The size band was right in ${percent(summary.bandRate)}.`;
}
