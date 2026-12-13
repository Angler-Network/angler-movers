import type { Note } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { askExamples } from './ask-examples.ts';

const note = (symbol: string, liquidity: number | undefined, createdAt: string) =>
  ({
    createdAt,
    move: { token: { symbol, name: symbol, mint: `${symbol}-mint` } },
    evidence:
      liquidity === undefined
        ? []
        : [{ id: 'e1', kind: 'liquidity', label: 'Liquidity', value: liquidity, unit: 'usd' }],
  }) as unknown as Note;

describe('the examples under the question field', () => {
  it('are the most liquid tokens with a note, one each, sent by mint', () => {
    const examples = askExamples([
      note('ZK256', 4_000, '2026-12-13T06:30:00Z'),
      note('BONK', 9_000_000, '2026-12-13T05:29:00Z'),
      note('WIF', 2_500_000, '2026-12-13T05:30:00Z'),
      note('BONK', 9_100_000, '2026-12-13T06:00:00Z'),
      note('JUP', 7_000_000, '2026-12-12T22:00:00Z'),
      note('NOPOOL', undefined, '2026-12-13T06:40:00Z'),
    ]);
    expect(examples.map((example) => example.label)).toEqual(['BONK', 'JUP', 'WIF']);
    expect(examples[0]?.query).toBe('BONK-mint');
  });
});
