import { decodeBase58 } from './base58.ts';

/** The field and the curve constant of ed25519 (RFC 8032, section 5.1). */
const P = 2n ** 255n - 19n;
const D = (-121665n * inverse(121666n)) % P;
const KEY_BYTES = 32;
const SIGN_BIT = 0x80;
const LAST = KEY_BYTES - 1;

function power(base: bigint, exponent: bigint): bigint {
  let result = 1n;
  let b = ((base % P) + P) % P;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % P;
    b = (b * b) % P;
    e >>= 1n;
  }
  return result;
}

function inverse(value: bigint): bigint {
  return power(value, P - 2n);
}

/**
 * Whether a Solana address is a point of the ed25519 curve, so a private key can exist for it. An
 * address off the curve is a program-derived address: no key signs for it, only the program that
 * derived it can. The point is decompressed as RFC 8032, section 5.1.3 does: the address is on the
 * curve when x² = (y² − 1) / (d·y² + 1) has a square root modulo p.
 */
export function isOnCurve(address: string): boolean {
  const bytes = decodeBase58(address);
  if (bytes.length !== KEY_BYTES) return false;
  const little = Uint8Array.from(bytes);
  little[LAST] = (little[LAST] ?? 0) & ~SIGN_BIT;
  let y = 0n;
  for (let index = LAST; index >= 0; index -= 1) y = (y << 8n) | BigInt(little[index] ?? 0);
  if (y >= P) return false;
  const y2 = (y * y) % P;
  const x2 = (((y2 - 1n + P) % P) * inverse((D * y2 + 1n) % P)) % P;
  return x2 === 0n || power(x2, (P - 1n) / 2n) === 1n;
}
