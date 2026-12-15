import { z } from 'zod';
import { base58Address } from '../util/address.ts';

/** A raw token amount in base units. Digits only, so `BigInt` cannot throw or read hex. */
const rawAmount = z.string().regex(/^\d+$/);

const decimals = z.number().int().min(0);

/** Result of `getTokenAccountsByOwner` with `jsonParsed`: only what the follow reads. */
export const tokenAccountsResultSchema = z.object({
  value: z.array(
    z.object({
      account: z.object({
        data: z.object({
          parsed: z.object({
            info: z.object({
              mint: base58Address,
              tokenAmount: z.object({ amount: rawAmount, decimals: decimals }),
            }),
          }),
        }),
      }),
    }),
  ),
});

const tokenAccountSchema = z.object({ mint: base58Address, amount: rawAmount, decimals });
export type TokenAccount = z.infer<typeof tokenAccountSchema>;

/** What the recorder stores and the fixture reader replays: one entry per token account, any program. */
export const walletAccountsSchema = z.object({
  fetchedAt: z.iso.datetime(),
  accounts: z.array(tokenAccountSchema),
});
export type WalletAccounts = z.infer<typeof walletAccountsSchema>;

export interface WalletReader {
  tokenAccounts(owner: string): Promise<WalletAccounts>;
}

/** A token the follow keeps: a CoinGecko coin held in the wallet, not a stablecoin. */
export const followedTokenSchema = z.object({
  mint: base58Address,
  coingeckoId: z.string().min(1),
  symbol: z.string(),
  name: z.string(),
});
export type FollowedToken = z.infer<typeof followedTokenSchema>;
