import { describe, expect, it } from 'vitest';
import type { Rpc } from '../rpc.ts';
import { receiverOf, recordTransfer } from './transfer.ts';

const MINT = 'HUMA1821qVDKta3u2ovmfDQeW2fSQouSKE8fkF44wvGw';
const TX =
  '42CZNi4Yh4ztdpH1AdanB1ivCBzbqd5aPsoepXgjD68EPSUZsnHYt6BVikBprjPASmUwupvJEpBCnW5f3RFz2NaX';
const SIGNER = 'F7p3dFrjRTbtRp8FRF6qHLomXbKRBzpvBLjtQcfcgmNe';
const RECEIVER = '2J845YZNNvDtPeTpAMku6hzjiUGnTcH2u4Tneh1zoVJQ';
const POOL = 'HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC';

const balance = (owner: string, amount: string, mint = MINT) => ({
  accountIndex: 2,
  mint,
  owner,
  programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  uiTokenAmount: { amount, decimals: 9, uiAmount: null, uiAmountString: '0' },
});

/** The shape of a real getTransaction answer (a HUMA buy of 8 Dec 2026), cut to its token balances. */
const routed = {
  blockTime: 1796741887,
  meta: {
    err: null,
    fee: 169060,
    preTokenBalances: [
      balance(SIGNER, '0'),
      balance(RECEIVER, '0'),
      balance(POOL, '31389991502633'),
      balance(SIGNER, '540490000', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'),
    ],
    postTokenBalances: [
      balance(SIGNER, '0'),
      balance(RECEIVER, '100127774914'),
      balance(POOL, '31289863727719'),
      balance(SIGNER, '0', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'),
    ],
  },
  transaction: { message: { accountKeys: [{ pubkey: SIGNER, signer: true }] } },
};

const answering =
  (result: unknown): Rpc =>
  async (_method, _params, schema) =>
    schema.parse(result);

describe('who received the token', () => {
  it('names the owner whose balance grew, not the signer, in a routed buy', async () => {
    const raw = await recordTransfer(answering(routed), TX, MINT);
    expect(raw.received).toEqual([{ owner: RECEIVER, amount: '100127774914' }]);
    expect(receiverOf(raw, SIGNER)).toEqual({ status: 'other', wallet: RECEIVER });
  });

  it('says the signer received it when its own balance grew', async () => {
    const own = {
      ...routed,
      meta: {
        ...routed.meta,
        preTokenBalances: [balance(SIGNER, '10')],
        postTokenBalances: [balance(SIGNER, '2505600633')],
      },
    };
    expect(receiverOf(await recordTransfer(answering(own), TX, MINT), SIGNER)).toEqual({
      status: 'same',
    });
  });

  it('names no receiver when the signer got none and two other owners did', async () => {
    const split = {
      ...routed,
      meta: {
        ...routed.meta,
        preTokenBalances: [],
        postTokenBalances: [
          balance('GpMZbSFeeWallet', '526767'),
          balance('7tqSWEFeeWallet', '1913545'),
        ],
      },
    };
    expect(receiverOf(await recordTransfer(answering(split), TX, MINT), SIGNER)).toBeUndefined();
  });

  it('throws for a transaction the node does not hold and for one that failed', async () => {
    await expect(recordTransfer(answering(null), TX, MINT)).rejects.toThrow('does not hold');
    const failed = {
      ...routed,
      meta: { ...routed.meta, err: { InstructionError: [0, 'Custom'] } },
    };
    await expect(recordTransfer(answering(failed), TX, MINT)).rejects.toThrow('failed');
  });
});
