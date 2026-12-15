import { z } from 'zod';
import { MS_PER_SEC } from '../../../util/time.ts';
import { type Rpc, RpcError } from '../rpc.ts';
import { signatureSchema } from './transfer.ts';

/** The node refuses a transaction of a newer version than this; the field takes at most a byte. */
const MAX_TRANSACTION_VERSION = 255;

/** `getTransaction`: only the block time and the error field. Null when the node does not hold the transaction. */
const checkResultSchema = z
  .object({
    blockTime: z.number().int().nullable().optional(),
    meta: z.object({ err: z.unknown() }).nullable(),
  })
  .nullable();

/** What Solana says about a transaction: it settled at `blockTime`, and whether it succeeded. */
export interface TxCheck {
  blockTime: string;
  succeeded: boolean;
}

/**
 * One `getTransaction` call. Throws when the node does not hold the transaction or gives no block
 * time, so a caller shows the link match only and never a check that was not made.
 */
export async function checkTransaction(rpc: Rpc, signature: string): Promise<TxCheck> {
  signatureSchema.parse(signature);
  const result = await rpc(
    'getTransaction',
    [signature, { encoding: 'json', maxSupportedTransactionVersion: MAX_TRANSACTION_VERSION }],
    checkResultSchema,
  );
  if (result?.meta == null || typeof result.blockTime !== 'number')
    throw new RpcError('getTransaction: the node does not hold the transaction');
  return {
    blockTime: new Date(result.blockTime * MS_PER_SEC).toISOString(),
    succeeded: result.meta.err === null,
  };
}
