import { z } from 'zod';
import type { Source } from '../../data-model.ts';
import { base58Address } from '../../util/address.ts';
import { rawAmount } from '../../util/raw-amount.ts';

export const mintSchema = base58Address;

const context = z.object({ slot: z.number().int() });

/** Result of `getAccountInfo` with `jsonParsed` on a mint. A revoked authority is `null`. */
export const mintAccountResultSchema = z.object({
  context,
  value: z
    .object({
      data: z.object({
        parsed: z.object({
          type: z.literal('mint'),
          info: z.object({
            decimals: z.number().int().min(0),
            supply: rawAmount,
            mintAuthority: z.string().nullable(),
            freezeAuthority: z.string().nullable(),
          }),
        }),
      }),
    })
    .nullable(),
});

/** What the recorder stores and the fixture source replays: the trimmed results of the RPC calls. */
export const rawMintSchema = z.object({
  fetchedAt: z.iso.datetime(),
  account: mintAccountResultSchema,
});
export type RawMint = z.infer<typeof rawMintSchema>;

export type Fact<T> = { value: T; source: Source };

export type TokenFacts = {
  mint: string;
  decimals: Fact<number>;
  /** Total supply in whole tokens. */
  supply: Fact<string>;
  /** `null` when the authority is revoked. */
  mintAuthority: Fact<string | null>;
  freezeAuthority: Fact<string | null>;
};

/** The owner program of the account at a holder address, `null` when the address holds no account. */
export type HolderAccount = { address: string; owner: string | null; source: Source };

export interface ChainSource {
  tokenFacts(mint: string): Promise<TokenFacts>;
  /** The accounts at the top-holder addresses of a mint. Demo mode answers for the addresses recorded only. */
  holderAccounts(mint: string, addresses: readonly string[]): Promise<HolderAccount[]>;
}
