import type { WhoKnewNote } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { netFlow } from './net-flow.ts';

const evidence = (values: Record<string, number>) =>
  Object.entries(values).map(([id, value]) => ({ id, value }));

const pool = (over: Partial<NonNullable<WhoKnewNote['summary']>[number]>) => ({
  pool: 'e0',
  series: 'all' as const,
  empty: false,
  buyers: [],
  ...over,
});

describe('netFlow', () => {
  it('takes the larger side of the pool with the most USD traded, and its price after', () => {
    const note = {
      evidence: evidence({ e1: 100, e2: 300, e3: 0, e4: 0, e5: -2.5 }),
      summary: [
        pool({ empty: true }),
        pool({ buyUsd: 'e1', sellUsd: 'e2', after: { change: 'e5' } }),
        pool({ buyUsd: 'e3', sellUsd: 'e4' }),
      ],
    };
    expect(netFlow(note)).toEqual({
      side: 'sell',
      share: 0.5,
      buyUsd: 100,
      sellUsd: 300,
      after: -2.5,
    });
  });

  it('draws nothing for a note whose pools hold no trade or have no figure', () => {
    expect(netFlow({ evidence: [], summary: [pool({ empty: true })] })).toBeUndefined();
    expect(
      netFlow({
        evidence: evidence({ e1: 0, e2: 0 }),
        summary: [pool({ buyUsd: 'e1', sellUsd: 'e2' })],
      }),
    ).toBeUndefined();
    expect(netFlow({ evidence: [], summary: undefined })).toBeUndefined();
  });
});
