import { describe, expect, it } from 'vitest';
import type { Rpc } from '../rpc.ts';
import { checkTransaction } from './tx-check.ts';

const SIGNATURE =
  '2SQoYXK5RKnFgTNCemNNSMfwxoysaZ8TatFVjU6MnXmdQkUfrjP7qBYgApfyNGxshiX7iuqqwR5rfbScCqKr9X4N';

/** An RPC that answers every call with `result`, read through the schema the caller gives. */
const answering =
  (result: unknown): Rpc =>
  async (_method, _params, schema) =>
    schema.parse(result);

describe('checkTransaction', () => {
  it('gives the block time and success of a transaction the node holds', async () => {
    await expect(
      checkTransaction(answering({ blockTime: 1_763_549_880, meta: { err: null } }), SIGNATURE),
    ).resolves.toEqual({ blockTime: '2025-11-19T10:58:00.000Z', succeeded: true });
  });

  it('says a transaction failed when its error field is set', async () => {
    const check = await checkTransaction(
      answering({ blockTime: 1_763_549_880, meta: { err: { InstructionError: [0, 'Custom'] } } }),
      SIGNATURE,
    );
    expect(check.succeeded).toBe(false);
  });

  it('throws when the node does not hold the transaction, so no badge is shown', async () => {
    await expect(checkTransaction(answering(null), SIGNATURE)).rejects.toThrow(
      'does not hold the transaction',
    );
    await expect(
      checkTransaction(answering({ blockTime: null, meta: { err: null } }), SIGNATURE),
    ).rejects.toThrow('does not hold the transaction');
  });

  it('throws when the RPC call fails', async () => {
    const down: Rpc = async () => {
      throw new Error('fetch failed');
    };
    await expect(checkTransaction(down, SIGNATURE)).rejects.toThrow('fetch failed');
  });

  it('refuses a value that is not a signature before any call', async () => {
    await expect(checkTransaction(answering(null), 'not a signature')).rejects.toThrow();
  });
});
