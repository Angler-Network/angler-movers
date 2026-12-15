import { createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { z } from 'zod';
import { MS_PER_SEC } from '../../../util/time.ts';
import type { Rpc } from '../rpc.ts';
import { decodeBase58, encodeBase58 } from '../tokens/base58.ts';

/** The SPL Memo program (v2): a transaction that carries text and moves nothing. */
const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const SECRET_KEY_BYTES = 64;
const SEED_BYTES = 32;
const BLOCKHASH_BYTES = 32;
/** PKCS#8 header of an Ed25519 private key; the 32 byte seed follows. */
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

/** Solana's compact-u16 length: seven bits at a time, low first. */
function compactU16(value: number): number[] {
  const out: number[] = [];
  let rest = value;
  while (rest > 0x7f) {
    out.push((rest & 0x7f) | 0x80);
    rest >>= 7;
  }
  out.push(rest);
  return out;
}

export interface MemoKey {
  secretKey: Uint8Array;
  /** The wallet address that pays the fee and signs. */
  address: string;
}

/** The public key that a seed derives. */
function publicKeyOf(seed: Uint8Array): Uint8Array {
  const privateKey = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(seed)]),
    format: 'der',
    type: 'pkcs8',
  });
  return createPublicKey(privateKey).export({ format: 'der', type: 'spki' }).subarray(-SEED_BYTES);
}

/**
 * A base58 secret key of 64 bytes (seed then public key), as wallets export it. The public half must
 * be the one the seed derives: a key that is not would sign for another wallet. The text is never kept in an error.
 */
export function parseSecretKey(text: string): MemoKey {
  let bytes: Uint8Array;
  try {
    bytes = decodeBase58(text.trim());
  } catch {
    throw new Error('The commit key is not base58');
  }
  if (bytes.length !== SECRET_KEY_BYTES) {
    throw new Error(
      `The commit key must be ${SECRET_KEY_BYTES} bytes: the seed and the public key`,
    );
  }
  const publicKey = bytes.slice(SEED_BYTES);
  if (!Buffer.from(publicKeyOf(bytes.slice(0, SEED_BYTES))).equals(Buffer.from(publicKey))) {
    throw new Error(
      'The commit key is not a key pair: its public half is not the one its seed gives',
    );
  }
  return { secretKey: bytes, address: encodeBase58(publicKey) };
}

/** The signed transaction, base64: one Memo instruction, the key pays the fee and signs. */
export function signMemoTransaction(key: MemoKey, blockhash: string, memo: string): string {
  const recent = decodeBase58(blockhash);
  if (recent.length !== BLOCKHASH_BYTES) throw new Error('The blockhash is not 32 bytes');
  const data = Buffer.from(memo, 'utf8');
  const message = Buffer.concat([
    // One signer, no read-only signer, one read-only unsigned account (the program).
    Buffer.from([1, 0, 1]),
    Buffer.from(compactU16(2)),
    Buffer.from(key.secretKey.slice(SEED_BYTES)),
    Buffer.from(decodeBase58(MEMO_PROGRAM)),
    Buffer.from(recent),
    Buffer.from(compactU16(1)),
    // Program index 1, one account (the signer), then the text.
    Buffer.from([1, ...compactU16(1), 0, ...compactU16(data.length)]),
    data,
  ]);
  const privateKey = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(key.secretKey.slice(0, SEED_BYTES))]),
    format: 'der',
    type: 'pkcs8',
  });
  const signature = sign(null, message, privateKey);
  return Buffer.concat([Buffer.from(compactU16(1)), signature, message]).toString('base64');
}

const blockhashSchema = z.object({ value: z.object({ blockhash: z.string() }) });
const statusesSchema = z.object({
  value: z.array(
    z
      .object({ confirmationStatus: z.string().nullable(), err: z.unknown(), slot: z.number() })
      .nullable(),
  ),
});

/** The cluster took the transaction but had not confirmed it when the wait ended: it may still land. */
export class MemoUnconfirmedError extends Error {
  override name = 'MemoUnconfirmedError';
  readonly signature: string;
  constructor(signature: string) {
    super('The memo transaction was sent but not confirmed in time');
    this.signature = signature;
  }
}

export interface MemoSent {
  signature: string;
  /** When the cluster says the block was made, ISO; absent when it did not say. */
  blockTime?: string;
}

export interface MemoSender {
  /** Sends the memo and waits until the cluster has confirmed it. Throws `MemoUnconfirmedError` when it was sent but not confirmed in time. */
  send(memo: string): Promise<MemoSent>;
}

const POLL_MS = 1_000;

/** A memo sender on one RPC node. It throws when the node refuses the transaction or the cluster rejects it. */
export function createMemoSender(
  rpc: Rpc,
  key: MemoKey,
  options: { confirmWaitSec: number; sleep?: (ms: number) => Promise<void> },
): MemoSender {
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  /** The block time of the slot, when the node answers: the memo is then dated by the cluster. */
  async function blockTimeOf(slot: number): Promise<string | undefined> {
    try {
      const seconds = await rpc('getBlockTime', [slot], z.number().nullable());
      return seconds === null ? undefined : new Date(seconds * MS_PER_SEC).toISOString();
    } catch {
      return undefined;
    }
  }
  return {
    async send(memo) {
      const { value } = await rpc(
        'getLatestBlockhash',
        [{ commitment: 'confirmed' }],
        blockhashSchema,
      );
      const signature = await rpc(
        'sendTransaction',
        [
          signMemoTransaction(key, value.blockhash, memo),
          { encoding: 'base64', preflightCommitment: 'confirmed' },
        ],
        z.string(),
      );
      for (let waited = 0; waited < options.confirmWaitSec * MS_PER_SEC; waited += POLL_MS) {
        const statuses = await rpc('getSignatureStatuses', [[signature]], statusesSchema);
        const status = statuses.value[0];
        if (status?.err) throw new Error('The cluster rejected the memo transaction');
        if (
          status?.confirmationStatus === 'confirmed' ||
          status?.confirmationStatus === 'finalized'
        ) {
          const blockTime = await blockTimeOf(status.slot);
          return { signature, ...(blockTime && { blockTime }) };
        }
        await sleep(POLL_MS);
      }
      throw new MemoUnconfirmedError(signature);
    },
  };
}

const transactionSchema = z
  .object({
    meta: z.object({ err: z.unknown() }).nullable(),
    blockTime: z.number().nullable().optional(),
    transaction: z.object({
      message: z.object({
        instructions: z.array(z.object({ programId: z.string(), parsed: z.unknown().optional() })),
      }),
    }),
  })
  .nullable();

export interface MemoOnChain {
  /** The text of the memo instruction. */
  text: string;
  /** ISO block time, when the node gives one. */
  blockTime?: string;
}

/** The memo a transaction carries, read from the chain; undefined when the node does not know the transaction, it failed, or it holds no memo. */
export async function readMemo(rpc: Rpc, signature: string): Promise<MemoOnChain | undefined> {
  const transaction = await rpc(
    'getTransaction',
    [
      signature,
      { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 },
    ],
    transactionSchema,
  );
  if (!transaction || transaction.meta?.err) return undefined;
  const memo = transaction.transaction.message.instructions.find(
    ({ programId, parsed }) => programId === MEMO_PROGRAM && typeof parsed === 'string',
  );
  if (typeof memo?.parsed !== 'string') return undefined;
  return {
    text: memo.parsed,
    ...(transaction.blockTime != null && {
      blockTime: new Date(transaction.blockTime * MS_PER_SEC).toISOString(),
    }),
  };
}
