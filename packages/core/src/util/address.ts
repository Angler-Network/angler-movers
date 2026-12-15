import { z } from 'zod';

/** A Solana address (mint, pool, account): base58, 32 to 44 characters. */
export const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const base58Address = z.string().regex(BASE58_ADDRESS);

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58 = BigInt(BASE58_ALPHABET.length);
const BITS_PER_BYTE = 8n;
const ADDRESS_BYTES = 32;

/** The length in bytes of a base58 string: each leading `1` is a zero byte, the rest is one number. */
function base58ByteLength(text: string): number {
  const leadingZeros = text.length - text.replace(/^1+/, '').length;
  let value = 0n;
  for (const char of text) value = value * BASE58 + BigInt(BASE58_ALPHABET.indexOf(char));
  let bytes = 0;
  for (let rest = value; rest > 0n; rest >>= BITS_PER_BYTE) bytes += 1;
  return leadingZeros + bytes;
}

/**
 * A Solana wallet address: base58 that decodes to 32 bytes. A string of the right alphabet and
 * length can still be a wallet address with a character cut off, which the RPC refuses with a
 * raw error.
 */
export const walletAddress = base58Address.refine(
  (text) => base58ByteLength(text) === ADDRESS_BYTES,
);
