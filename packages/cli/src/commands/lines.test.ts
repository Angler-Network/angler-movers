import type { WhoKnewNote } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { runLine, whoKnewLine } from './lines.ts';

type Pool = NonNullable<WhoKnewNote['summary']>[number];

const source = {
  provider: 'coingecko' as const,
  url: 'https://x.test',
  endpoint: '/e',
  fetchedAt: '',
};
const evidence = [
  { id: 'e1', kind: 'wallet', label: 'wallet', value: 'WalletA', source },
  { id: 'e2', kind: 'wallet', label: 'wallet', value: 'WalletB', source },
] as unknown as WhoKnewNote['evidence'];

const pool = (extra: Partial<Pool>): Pool => ({
  pool: 'e9',
  series: 'all',
  empty: false,
  buyers: [],
  ...extra,
});
const buyer = (wallet: string) => ({ wallet, usd: 'e8', tx: 'e7' });

function lineOf(summary: Pool[] | undefined): string {
  return whoKnewLine({
    token: { symbol: 'KMNO', mint: 'M' },
    news: { id: 7 },
    summary,
    evidence,
  } as unknown as WhoKnewNote);
}

describe('whoKnewLine', () => {
  it.each([
    [
      'one buyer, whole window',
      [pool({ dataFor: 'whole', buyers: [buyer('e1')] })],
      'note written: KMNO, news 7, 1 buyer listed before publication, whole window covered',
    ],
    [
      'the same wallet in two series counts once, data for part of the window',
      [
        pool({ dataFor: 'part', buyers: [buyer('e1')] }),
        pool({ series: 'large', dataFor: 'whole', buyers: [buyer('e1'), buyer('e2')] }),
      ],
      'note written: KMNO, news 7, 2 buyers listed before publication, part of the window covered',
    ],
    [
      'a covered window with no trade',
      [pool({ empty: true, dataFor: 'whole' })],
      'note written: KMNO, news 7, No trades in the window',
    ],
    ['a note stored before the summary existed', undefined, 'note written: KMNO, news 7'],
  ])('says what was found: %s', (_name, summary, line) => {
    expect(lineOf(summary)).toBe(line);
  });
});

describe('runLine', () => {
  const run = { grades: [], waiting: 0, deferred: 0, skipped: 0, failed: 0 };

  it('puts every stored note in one count: the earlier grades, the notes with no expectation and the hidden ones too', () => {
    expect(
      runLine({ ...run, grades: [{}], earlier: 1, waiting: 2, noExpectation: 1 } as never, 3),
    ).toBe('grade: 2 graded (1 new), 2 waiting, 1 without an expectation, 3 hidden');
  });

  it('does not split graded when every grade is new', () => {
    expect(runLine({ ...run, grades: [{}], earlier: 0, noExpectation: 1 } as never, 0)).toBe(
      'grade: 1 graded, 1 without an expectation',
    );
  });

  it('prints no zero as a finding: only the counts above zero, or that nothing is stored', () => {
    expect(runLine({ ...run, earlier: 0, noExpectation: 0 } as never, 0)).toBe(
      'grade: no stored note to grade',
    );
  });
});
