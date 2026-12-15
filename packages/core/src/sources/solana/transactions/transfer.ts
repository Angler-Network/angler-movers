import { z } from 'zod';
import { rawAmount } from '../../../util/raw-amount.ts';
import { type Rpc, RpcError } from '../rpc.ts';
import { mintSchema } from '../schema.ts';

/** The node refuses a transaction of a newer version than this; the field takes at most a byte. */
const MAX_TRANSACTION_VERSION = 255;

const BASE58_SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

export const signatureSchema = z.string().regex(BASE58_SIGNATURE);

const tokenBalance = z.object({
  mint: z.string(),
  owner: z.string().optional(),
  uiTokenAmount: z.object({ amount: rawAmount }),
});

/** Result of `getTransaction` with `jsonParsed`: only the fields the receiver is read from. Null when the node does not hold the transaction. */
export const transactionResultSchema = z
  .object({
    meta: z
      .object({
        err: z.unknown(),
        preTokenBalances: z.array(tokenBalance).nullish(),
        postTokenBalances: z.array(tokenBalance).nullish(),
      })
      .nullable(),
  })
  .nullable();

/** The owners whose balance of one mint grew in one transaction, as the recorder stores and the fixture source replays. */
export const rawTransferSchema = z.object({
  fetchedAt: z.iso.datetime(),
  mint: mintSchema,
  received: z.array(z.object({ owner: z.string(), amount: rawAmount })),
});
export type RawTransfer = z.infer<typeof rawTransferSchema>;

export interface TransferSource {
  /** Who received `mint` in the transaction. Throws when the node does not hold it, it failed, or the read failed. */
  transfer(txHash: string, mint: string): Promise<RawTransfer>;
}

/** Where `recordTransfer` output lives, relative to the fixtures root. */
export const transferFixturePath = (txHash: string): string => `solana/tx/${txHash}.json`;

function totals(
  balances: readonly z.infer<typeof tokenBalance>[] | null | undefined,
  mint: string,
) {
  const byOwner = new Map<string, bigint>();
  for (const { mint: balanceMint, owner, uiTokenAmount } of balances ?? []) {
    if (balanceMint !== mint || owner === undefined) continue;
    byOwner.set(owner, (byOwner.get(owner) ?? 0n) + BigInt(uiTokenAmount.amount));
  }
  return byOwner;
}

/** One `getTransaction` call: the owners whose balance of the mint grew, from the balances before and after. */
export async function recordTransfer(
  rpc: Rpc,
  txHash: string,
  mint: string,
  now: Date = new Date(),
): Promise<RawTransfer> {
  signatureSchema.parse(txHash);
  mintSchema.parse(mint);
  const result = await rpc(
    'getTransaction',
    [txHash, { encoding: 'jsonParsed', maxSupportedTransactionVersion: MAX_TRANSACTION_VERSION }],
    transactionResultSchema,
  );
  if (result?.meta == null)
    throw new RpcError('getTransaction: the node does not hold the transaction');
  if (result.meta.err !== null) throw new RpcError('getTransaction: the transaction failed');
  const before = totals(result.meta.preTokenBalances, mint);
  const after = totals(result.meta.postTokenBalances, mint);
  const received = [...after].flatMap(([owner, post]) => {
    const grew = post - (before.get(owner) ?? 0n);
    return grew > 0n ? [{ owner, amount: grew.toString() }] : [];
  });
  return { fetchedAt: now.toISOString(), mint, received };
}

/**
 * Who received the token in a buy that a wallet signed. `same`: the signer did. `other`: one other
 * wallet did, and the signer did not. Undefined when no wallet, or more than one besides the signer,
 * did (a routed or bot transaction), so the data does not name one receiver.
 */
export type Receiver = { status: 'same' } | { status: 'other'; wallet: string };

export function receiverOf({ received }: RawTransfer, signer: string): Receiver | undefined {
  if (received.some(({ owner }) => owner === signer)) return { status: 'same' };
  const [only, ...rest] = received;
  return only && rest.length === 0 ? { status: 'other', wallet: only.owner } : undefined;
}
