import { describe, expect, it } from 'vitest';
import { expectation, NOTED_AT, settings } from '../../testing/grade.ts';
import { gradeProgress } from './progress.ts';

const HOUR_MS = 3_600_000;
const at = (offsetMs: number) => new Date(Date.parse(NOTED_AT) + offsetMs);
const withCall = (id: string) => ({ id, createdAt: NOTED_AT, expectation: expectation() });
const outcome = (status: 'graded' | 'ungraded') =>
  ({ status, ...(status === 'ungraded' && { reason: 'start_missing' }) }) as never;

describe('gradeProgress', () => {
  it('puts each note in exactly one bucket', () => {
    const notes = [
      { id: 'none', createdAt: NOTED_AT },
      withCall('waits'),
      withCall('due'),
      withCall('graded'),
      withCall('ungraded'),
    ];
    const grades = [
      { noteId: 'graded', outcome: outcome('graded') },
      { noteId: 'ungraded', outcome: outcome('ungraded') },
    ];
    const late = at(settings.delaySec * 1000 + settings.settleSec * 1000);
    const early = at(settings.delaySec * 1000 - 1);

    expect(gradeProgress(notes, grades, settings, late)).toMatchObject({
      notes: 5,
      withoutExpectation: 1,
      waiting: 0,
      due: 2,
      graded: 1,
      ungraded: 1,
    });
    expect(gradeProgress(notes, grades, settings, early)).toMatchObject({ waiting: 2, due: 0 });
  });

  it('knows when the first hour has passed, so an empty rate can be explained', () => {
    const notes = [{ id: 'none', createdAt: NOTED_AT }];
    expect(gradeProgress(notes, [], settings, at(HOUR_MS - 1)).firstHourPassed).toBe(false);
    expect(gradeProgress(notes, [], settings, at(HOUR_MS)).firstHourPassed).toBe(true);
  });
});
