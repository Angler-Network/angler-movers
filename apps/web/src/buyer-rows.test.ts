import type { WhoKnewNote } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { rowsByReceiver } from './buyer-rows.ts';

const item = (id: string, value: string) =>
  ({ id, value }) as unknown as WhoKnewNote['evidence'][number];

const buyer = (wallet: string, receiver?: string) => ({
  wallet,
  usd: `${wallet}-usd`,
  tx: `${wallet}-tx`,
  ...(receiver && { receiver }),
});

describe('rowsByReceiver', () => {
  it('makes one row of two signers that credited the same receiver, and keeps both signers', () => {
    const byId = new Map(
      [item('s1', 'Signer1'), item('s2', 'Signer2'), item('r1', 'Recv'), item('r2', 'Recv')].map(
        (entry) => [entry.id, entry] as const,
      ),
    );
    const rows = rowsByReceiver([buyer('s1', 'r1'), buyer('s2', 'r2')], byId as never);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.signers.map(({ wallet }) => wallet)).toEqual(['s1', 's2']);
  });

  it('takes the signer for the receiver where none was read, and keeps other wallets apart', () => {
    const byId = new Map(
      [item('s1', 'A'), item('s2', 'B')].map((entry) => [entry.id, entry] as const),
    );
    expect(rowsByReceiver([buyer('s1'), buyer('s2')], byId as never)).toHaveLength(2);
  });
});
