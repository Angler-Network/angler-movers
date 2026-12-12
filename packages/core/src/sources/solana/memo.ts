import { createPrivateKey, sign } from 'node:crypto';
import { z } from 'zod';
import { decodeBase58, encodeBase58 } from './base58.ts';
import type { Rpc } from './rpc.ts';

/** The SPL Memo program (v2): a transaction that carries text and moves nothing. */
const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const SECRET_KEY_BYTES = 64;
const SEED_BYTES = 32;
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

/** A base58 secret key of 64 bytes (seed then public key), as wallets export it. The text is never kept in an error. */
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
  return { secretKey: bytes, address: encodeBase58(bytes.slice(SEED_BYTES)) };
}

/** The signed transaction, base64: one Memo instruction, the key pays the fee and signs. */
export function signMemoTransaction(key: MemoKey, blockhash: string, memo: string): string {
  const data = Buffer.from(memo, 'utf8');
  const message = Buffer.concat([
    // One signer, no read-only signer, one read-only unsigned account (the program).
    Buffer.from([1, 0, 1]),
    Buffer.from(compactU16(2)),
    Buffer.from(key.secretKey.slice(SEED_BYTES)),
    Buffer.from(decodeBase58(MEMO_PROGRAM)),
    Buffer.from(decodeBase58(blockhash)),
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
    z.object({ confirmationStatus: z.string().nullable(), err: z.unknown() }).nullable(),
  ),
});

export interface MemoSender {
  /** Sends the memo and waits until the cluster has confirmed it; returns the signature. */
  send(memo: string): Promise<string>;
}

const POLL_MS = 1_000;

/** A memo sender on one RPC node. It throws when the node refuses the transaction or does not confirm it in time. */
export function createMemoSender(
  rpc: Rpc,
  key: MemoKey,
  options: { confirmWaitSec: number; sleep?: (ms: number) => Promise<void> },
): MemoSender {
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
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
      for (let waited = 0; waited < options.confirmWaitSec * 1_000; waited += POLL_MS) {
        const statuses = await rpc('getSignatureStatuses', [[signature]], statusesSchema);
        const status = statuses.value[0];
        if (status?.err) throw new Error('The cluster rejected the memo transaction');
        if (
          status?.confirmationStatus === 'confirmed' ||
          status?.confirmationStatus === 'finalized'
        ) {
          return signature;
        }
        await sleep(POLL_MS);
      }
      throw new Error('The memo transaction was not confirmed in time');
    },
  };
}
