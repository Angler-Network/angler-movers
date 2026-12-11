import type { Evidence, PoolSummary } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { buyerRows } from './buyer-rows.ts';

const values: Record<string, string | number> = {
  w1: 'WalletOne',
  w2: 'WalletTwo',
  r1: 'ReceiverOne',
  u1: 100,
  u2: 250,
  u3: 40,
  s1: 30,
  s2: 0,
  t1: 60,
  t2: 200,
  t3: 40,
};
const byId = new Map(
  Object.entries(values).map(([id, value]) => [id, { id, value } as unknown as Evidence]),
);
const buyer = (over: Partial<PoolSummary['buyers'][number]>) => ({
  wallet: 'w1',
  usd: 'u1',
  tx: 'x',
  txUsd: 't1',
  soldUsd: 's1',
  soldCount: 'c',
  ...over,
});

describe('buyerRows', () => {
  it('makes two signers that bought for one receiver a single buyer, with the sums and the largest transaction', () => {
    const rows = buyerRows(
      [
        buyer({ wallet: 'w1', receiver: 'r1' }),
        buyer({ wallet: 'w2', receiver: 'r1', usd: 'u2', txUsd: 't2', soldUsd: 's2' }),
      ],
      byId,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ receiver: 'r1', boughtUsd: 350, soldUsd: 30 });
    expect(rows[0]?.largest.wallet).toBe('w2');
    expect(rows[0]?.signer).toBeUndefined();
  });

  it('names the signer only when it differs from the receiver, and ranks the larger buyer first', () => {
    const rows = buyerRows(
      [
        buyer({ wallet: 'w1', usd: 'u3', txUsd: 't3' }),
        buyer({ wallet: 'w2', receiver: 'r1', usd: 'u2' }),
      ],
      byId,
    );
    expect(rows.map((row) => row.receiver)).toEqual(['r1', 'w1']);
    expect(rows.map((row) => row.signer)).toEqual(['w2', undefined]);
  });

  it('leaves the sold total out when a signer sold figure was not stored', () => {
    const [row] = buyerRows([buyer({ soldUsd: undefined })], byId);
    expect(row?.soldUsd).toBeUndefined();
  });
});
