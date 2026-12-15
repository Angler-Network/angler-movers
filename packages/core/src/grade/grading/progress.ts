import { MS_PER_SEC } from '../../util/time.ts';
import type { Expectation } from '../schema/expectation-schema.ts';
import type { Grade } from '../schema/grade-schema.ts';
import { type GradeSettings, readyAt } from './grade.ts';

export type GradeProgress = {
  /** Every note counted below. */
  notes: number;
  /** The rule made no call: the trades disagreed with the move, were too few, or the evidence lacked a figure. */
  withoutExpectation: number;
  /** An expectation whose hour, plus the settle time, has not passed. */
  waiting: number;
  /** An expectation that is ready and has no grade yet: the grading step has not run for it. */
  due: number;
  graded: number;
  /** Graded as ungraded (no candle, pool gone): stored, not in the hit rate. */
  ungraded: number;
  /** An hour has passed since the oldest note was written. */
  firstHourPassed: boolean;
};

type CountedNote = {
  id: string;
  createdAt: string;
  expectation?: Pick<Expectation, 'at'> | undefined;
};

/** Where each note stands in the grading step, so a page can say why a hit rate is empty. */
export function gradeProgress(
  notes: readonly CountedNote[],
  grades: readonly Pick<Grade, 'noteId' | 'outcome'>[],
  settings: GradeSettings,
  now: Date,
): GradeProgress {
  const outcomes = new Map(grades.map((grade) => [grade.noteId, grade.outcome.status]));
  const progress: GradeProgress = {
    notes: notes.length,
    withoutExpectation: 0,
    waiting: 0,
    due: 0,
    graded: 0,
    ungraded: 0,
    firstHourPassed: notes.some(
      ({ createdAt }) => Date.parse(createdAt) + settings.delaySec * MS_PER_SEC <= now.getTime(),
    ),
  };
  for (const { id, expectation } of notes) {
    const status = outcomes.get(id);
    if (status === 'graded') progress.graded++;
    else if (status) progress.ungraded++;
    else if (!expectation) progress.withoutExpectation++;
    else if (now < readyAt(expectation, settings)) progress.waiting++;
    else progress.due++;
  }
  return progress;
}
