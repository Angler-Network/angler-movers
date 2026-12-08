import { z } from 'zod';

export class InvalidIdError extends Error {
  override name = 'InvalidIdError';
}

const base58Address = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
const coinId = z.string().regex(/^[a-z0-9-]+$/);

function checked(schema: z.ZodString, kind: string, value: string): string {
  if (!schema.safeParse(value).success) throw new InvalidIdError(`Not a valid ${kind}`);
  return encodeURIComponent(value);
}

/** Ids go into a URL path and a fixture path: check them at the source boundary, never later. */
export const segment = {
  mint: (value: string) => checked(base58Address, 'Solana mint address', value),
  pool: (value: string) => checked(base58Address, 'Solana pool address', value),
  coin: (value: string) => checked(coinId, 'Coingecko coin id', value),
};
