import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decodeBase58, encodeBase58 } from './base58.ts';
import { createMemoSender, parseSecretKey, signMemoTransaction } from './memo.ts';
import type { Rpc } from './rpc.ts';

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
      return { value: [status === null ? null : { confirmationStatus: status, err: null }] };
    }) as unknown as Rpc;
    return { rpc, calls };
  };

  it('sends once and returns the signature when the cluster confirms', async () => {
    const { rpc, calls } = rpcOf([null, 'processed', 'confirmed']);
    const sender = createMemoSender(rpc, key, { confirmWaitSec: 10, sleep: async () => {} });
    expect(await sender.send('x')).toBe('SIGNATURE');
    expect(calls.filter((call) => call === 'sendTransaction')).toHaveLength(1);
  });

  it('throws when the cluster does not confirm in time', async () => {
    const { rpc } = rpcOf([null]);
    const sender = createMemoSender(rpc, key, { confirmWaitSec: 2, sleep: async () => {} });
    await expect(sender.send('x')).rejects.toThrow('not confirmed');
  });
});
