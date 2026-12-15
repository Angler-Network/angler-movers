import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Rpc } from '../rpc.ts';
import { decodeBase58, encodeBase58 } from '../tokens/base58.ts';
import {
  createMemoSender,
  MemoUnconfirmedError,
  parseSecretKey,
  readMemo,
  signMemoTransaction,
} from './memo.ts';

/** A key as a wallet exports it: the 32 byte seed then the 32 byte public key, in base58. */
function newKey() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32);
  const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  return { text: encodeBase58(Buffer.concat([seed, pub])), pub, publicKey };
}

const BLOCKHASH = encodeBase58(Uint8Array.from({ length: 32 }, (_, i) => i + 1));

describe('base58', () => {
  it.each([[[0, 0, 1, 2, 255]], [[1]], [[0]], [[]]])('round trips %j', (bytes) => {
    expect([...decodeBase58(encodeBase58(Uint8Array.from(bytes)))]).toEqual(bytes);
  });
});

describe('the memo transaction', () => {
  it('is one signed Memo instruction: the signature checks against the key, and the text is the data', () => {
    const { text, pub, publicKey } = newKey();
    const key = parseSecretKey(text);
    expect(key.address).toBe(encodeBase58(pub));
    const raw = Buffer.from(
      signMemoTransaction(key, BLOCKHASH, 'angler-movers/whoknew/1:abc'),
      'base64',
    );
    expect(raw[0]).toBe(1);
    const signature = raw.subarray(1, 65);
    const message = raw.subarray(65);
    expect(verify(null, message, publicKey, signature)).toBe(true);
    // Header, two accounts (the signer and the Memo program), the blockhash, one instruction.
    expect([...message.subarray(0, 4)]).toEqual([1, 0, 1, 2]);
    expect(message.subarray(4, 36).equals(pub)).toBe(true);
    expect(encodeBase58(message.subarray(36, 68))).toBe(
      'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
    );
    expect(encodeBase58(message.subarray(68, 100))).toBe(BLOCKHASH);
    expect(message.subarray(100).toString('utf8')).toContain('angler-movers/whoknew/1:abc');
  });

  it('refuses a key whose public half is not the one its seed gives, without printing it', () => {
    const { text } = newKey();
    const bytes = decodeBase58(text);
    const other = newKey();
    const mixed = encodeBase58(
      Buffer.concat([bytes.slice(0, 32), decodeBase58(other.text).slice(32)]),
    );
    expect(() => parseSecretKey(mixed)).toThrow('not a key pair');
    try {
      parseSecretKey(mixed);
    } catch (error) {
      expect(String(error)).not.toContain(mixed);
    }
  });

  it('refuses a blockhash that is not 32 bytes', () => {
    const key = parseSecretKey(newKey().text);
    expect(() => signMemoTransaction(key, encodeBase58(Uint8Array.from([1, 2, 3])), 'x')).toThrow(
      '32 bytes',
    );
  });

  it('refuses a key that is not the seed and the public key, without printing it', () => {
    const secret = encodeBase58(Uint8Array.from({ length: 10 }, () => 7));
    expect(() => parseSecretKey(secret)).toThrow('64 bytes');
    try {
      parseSecretKey(secret);
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
  });
});

describe('the memo sender', () => {
  const key = parseSecretKey(newKey().text);
  const rpcOf = (statuses: (string | null)[]) => {
    const calls: string[] = [];
    let poll = 0;
    const rpc = (async (method: string) => {
      calls.push(method);
      if (method === 'getLatestBlockhash') return { value: { blockhash: BLOCKHASH } };
      if (method === 'sendTransaction') return 'SIGNATURE';
      const status = statuses[Math.min(poll++, statuses.length - 1)];
      if (method === 'getBlockTime') return 1_796_700_000;
      return {
        value: [status === null ? null : { confirmationStatus: status, err: null, slot: 5 }],
      };
    }) as unknown as Rpc;
    return { rpc, calls };
  };

  it('sends once and returns the signature when the cluster confirms', async () => {
    const { rpc, calls } = rpcOf([null, 'processed', 'confirmed']);
    const sender = createMemoSender(rpc, key, { confirmWaitSec: 10, sleep: async () => {} });
    expect(await sender.send('x')).toEqual({
      signature: 'SIGNATURE',
      blockTime: '2026-12-08T03:20:00.000Z',
    });
    expect(calls.filter((call) => call === 'sendTransaction')).toHaveLength(1);
  });

  it('throws with the signature when the cluster does not confirm in time', async () => {
    const { rpc } = rpcOf([null]);
    const sender = createMemoSender(rpc, key, { confirmWaitSec: 2, sleep: async () => {} });
    const error = await sender.send('x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MemoUnconfirmedError);
    expect((error as MemoUnconfirmedError).signature).toBe('SIGNATURE');
  });
});

describe('reading a memo from the chain', () => {
  const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
  const rpcOf = (answer: unknown) => (async () => answer) as unknown as Rpc;

  it('returns the text of the memo instruction and the block time', async () => {
    const answer = {
      meta: { err: null },
      blockTime: 1_796_700_000,
      transaction: {
        message: { instructions: [{ programId: MEMO, parsed: 'angler-movers/whoknew/1:abc' }] },
      },
    };
    expect(await readMemo(rpcOf(answer), 'SIG')).toEqual({
      text: 'angler-movers/whoknew/1:abc',
      blockTime: '2026-12-08T03:20:00.000Z',
    });
  });

  it.each([
    ['a transaction the node does not know', null],
    ['a failed transaction', { meta: { err: {} }, transaction: { message: { instructions: [] } } }],
    [
      'a transaction of another program',
      {
        meta: { err: null },
        transaction: { message: { instructions: [{ programId: 'X', parsed: 'y' }] } },
      },
    ],
  ])('finds no memo in %s', async (_name, answer) => {
    expect(await readMemo(rpcOf(answer), 'SIG')).toBeUndefined();
  });
});
