import { describe, expect, it } from 'vitest';
import { dueText, stepTime } from './step-time.ts';

const NOW = Date.parse('2026-12-13T23:50:00.000Z');

describe('a step time of the agent panel', () => {
  it('is the clock alone on the day of the visit', () => {
    expect(stepTime('2026-12-13T21:05:00.000Z', NOW)).toBe('21:05 UTC');
  });

  it('carries the date on another day, so a recorded run does not read as today', () => {
    expect(stepTime('2026-12-08T13:13:06.000Z', NOW)).toBe('8 Dec 2026, 13:13 UTC');
  });
});

describe('when a grade is due', () => {
  it('says the time left when it is still to come', () => {
    expect(dueText('2026-12-14T00:20:00.000Z', NOW)).toBe(
      'due at 14 Dec 2026, 00:20 UTC, in 30 min',
    );
    expect(dueText('2026-12-13T23:55:00.000Z', NOW)).toBe('due at 23:55 UTC, in 5 min');
  });

  it('says it was due, with its date, once past', () => {
    expect(dueText('2026-12-08T13:13:06.000Z', NOW)).toBe(
      'was due at 8 Dec 2026, 13:13 UTC: see the track record',
    );
  });
});
