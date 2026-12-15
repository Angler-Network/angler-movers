import { z } from 'zod';
import { base58Address } from '../../util/address.ts';

export class InvalidIdError extends Error {
  override name = 'InvalidIdError';
}

const coinId = z.string().regex(/^[a-z0-9-]+$/);
/** A token symbol: letters and digits. */
export const tokenSymbol = z.string().regex(/^[A-Za-z0-9]{1,20}$/);

function checked(schema: z.ZodString, kind: string, value: string): string {
  if (!schema.safeParse(value).success) throw new InvalidIdError(`Not a valid ${kind}`);
  return encodeURIComponent(value);
}

/** Ids go into a URL path and a fixture path: check them at the source boundary, never later. */
export const segment = {
  mint: (value: string) => checked(base58Address, 'Solana mint address', value),
  wallet: (value: string) => checked(base58Address, 'Solana wallet address', value),
  pool: (value: string) => checked(base58Address, 'Solana pool address', value),
  coin: (value: string) => checked(coinId, 'CoinGecko coin id', value),
  symbol: (value: string) => checked(tokenSymbol, 'token symbol', value),
};
