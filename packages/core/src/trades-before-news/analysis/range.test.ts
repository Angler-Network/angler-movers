import { describe, expect, it } from 'vitest';
import { SEC, T } from '../../testing/prenews.ts';
import { rangeSeries } from './range.ts';

const response = (secondsBefore: number[], nextCursor: string | null) => ({
  data: {
    data: secondsBefore.map((s) => ({
      attributes: {
        block_timestamp: new Date(T - s * SEC).toISOString(),
        tx_hash: `tx${s}`,
        kind: 'buy' as const,
        from_token_address: 'a',
        to_token_address: 'b',
        from_token_amount: 1,
        to_token_amount: 2,
        volume_in_usd: 5,
      },
    })),
    meta: { next_cursor: nextCursor },
  },
  endpoint: '/e',
  pageUrl: 'https://p.test',
  fixture: 'f.json',
});

const read = { fromMs: T - 1800 * SEC, toMs: T, indexedUntilMs: T + 60 * SEC };

describe('rangeSeries', () => {
  it('covers the whole range when the route says no page follows', () => {
    const series = rangeSeries(response([300, 100], null) as never, read);
    expect(series).toMatchObject({ from: read.fromMs, to: T });
    expect(series.trades).toHaveLength(2);
  });

  it('starts a cut read after its oldest second and drops the trades before that, so the figures match the range', () => {
    const series = rangeSeries(response([300, 299.5, 100], 'more') as never, read);
    expect(series.from).toBe(T - 299 * SEC);
    expect(series.trades.map((t) => t.txHash)).toEqual(['tx100']);
  });

  it('ends where the index does when the news is newer than the index', () => {
    const series = rangeSeries(response([100], null) as never, {
      ...read,
      indexedUntilMs: T - 20 * SEC,
    });
    expect(series.to).toBe(T - 20 * SEC);
  });
});
