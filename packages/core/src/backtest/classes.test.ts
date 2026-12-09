import { describe, expect, it } from 'vitest';
import { classesOf } from './classes.ts';

const edges = { sizeFlatPct: 1, sizeLargePct: 5, crashPct: 10 };
const graded = (returnPct: number, maxDropPct: number | null) => ({
  status: 'graded' as const,
  startUsd: 1,
  endUsd: 1 + returnPct / 100,
  returnPct,
  maxDropPct,
  maxRisePct: 0,
});

describe('classes of the three calls', () => {
  it.each([
    {
      name: 'a pump that goes on',
      ret: 6,
      drop: -2,
      move: 'up',
      want: ['large', 'no_crash', 'continued'],
    },
    {
      name: 'a pump that turns',
      ret: -2,
      drop: -4,
      move: 'up',
      want: ['small', 'no_crash', 'reversed'],
    },
    {
      name: 'a dump that turns',
      ret: 3,
      drop: -1,
      move: 'down',
      want: ['small', 'no_crash', 'reversed'],
    },
    {
      name: 'a crash inside an hour that ends flat',
      ret: 0.5,
      drop: -12,
      move: 'up',
      want: ['flat', 'crash', 'flat'],
    },
    {
      name: 'an hour with no candle after the first',
      ret: 2,
      drop: null,
      move: 'up',
      want: ['small', 'no_crash', 'continued'],
    },
    {
      name: 'a drop of exactly the crash size',
      ret: -3,
      drop: -10,
      move: 'down',
      want: ['small', 'crash', 'continued'],
    },
  ] as const)('$name', ({ ret, drop, move, want }) => {
    const { size, risk, continuation } = classesOf(graded(ret, drop), move, edges);
    expect([size, risk, continuation]).toEqual(want);
  });
});
