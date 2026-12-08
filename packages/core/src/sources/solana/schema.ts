import { z } from 'zod';
import type { Source } from '../../model.ts';

const BASE58_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const mintSchema = z.string().regex(BASE58_MINT);

/** A raw token amount in base units. Digits only, so `BigInt` cannot throw or read hex. */
const rawAmount = z.string().regex(/^\d+$/);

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

/** Result of `getTokenLargestAccounts`. */
export const largestResultSchema = z.object({
  context,
  value: z.array(z.object({ address: z.string(), amount: rawAmount })),
});

/**
 * The holders part of a recording. Public RPC nodes refuse `getTokenLargestAccounts`, so a recording
 * made on one says why the holders are missing instead of failing.
 */
export const holdersRecordSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), largest: largestResultSchema }),
  z.object({ status: z.literal('unavailable'), reason: z.string() }),
]);

/** What the recorder stores and the fixture source replays: the trimmed results of the RPC calls. */
export const rawMintSchema = z.object({
  fetchedAt: z.iso.datetime(),
  account: mintAccountResultSchema,
  holders: holdersRecordSchema,
});
export type RawMint = z.infer<typeof rawMintSchema>;

export type Fact<T> = { value: T; source: Source };

export type Holder = {
  /** A token account, not a wallet: one wallet can own several, and exchanges and pools show up here. */
  address: string;
  /** Whole tokens. */
  amount: string;
  /** `null` when the supply is zero. */
  sharePct: number | null;
};

export type Holders =
  | {
      status: 'ok';
      topHolders: Fact<Holder[]>;
      /** Share of the supply held by the listed accounts together. */
      topHoldersSharePct: Fact<number | null>;
    }
  | { status: 'unavailable'; reason: string };

export type TokenFacts = {
  mint: string;
  decimals: Fact<number>;
  /** Total supply in whole tokens. */
  supply: Fact<string>;
  /** `null` when the authority is revoked. */
  mintAuthority: Fact<string | null>;
  freezeAuthority: Fact<string | null>;
  /** Needs a keyed RPC: public nodes refuse the method behind it. */
  holders: Holders;
};

export interface ChainSource {
  tokenFacts(mint: string): Promise<TokenFacts>;
}
