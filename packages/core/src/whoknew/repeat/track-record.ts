import { z } from 'zod';
import type { CollectedEvents } from './repeat-events.ts';
import type { RepeatEvent } from './repeat-schema.ts';

/**
 * The track record of a wallet before news: in how many notes it was a top net buyer before the
 * publication (`n`), and in how many of those the pool price in the hour after rose (`k`), as the
 * notes stored it. It counts what the data holds. A price that followed a purchase is no sign that
 * the wallet knew anything, and a small number of notes is a small sample.
 */

const walletTrackNoteSchema = z.object({
  id: z.string(),
  symbol: z.string(),
  mint: z.string(),
  publishedAt: z.iso.datetime(),
  /** Bought minus sold in the window, USD, in the pools of the token where the wallet is listed. */
  netUsd: z.number(),
  /** The stored change of the lead pool price in the hour after the publication. */
  priceAfterPct: z.number(),
});
export type WalletTrackNote = z.infer<typeof walletTrackNoteSchema>;

export const walletTrackSchema = z.object({
  wallet: z.string(),
  walletUrl: z.httpUrl(),
  /** Notes where the wallet was a top net buyer and the note holds a complete price after. */
  n: z.number().int().min(1),
  /** Of those, the notes where the price rose in the hour after. */
  k: z.number().int().min(0),
  /** `k / n`, shown only from `minRateNotes` notes: a rate of two notes says nothing. */
  rate: z.number().min(0).max(1).nullable(),
  /** Its number of tokens, or the share it sold of what it bought, is high against all wallets read. */
  likelyMarketMaker: z.boolean(),
  tokenCount: z.number().int().min(1),
  /** Share of the USD bought that the wallet sold in the same windows. Absent where the notes kept no sells. */
  soldShare: z.number().min(0).optional(),
  /** Publication of the newest counted note. */
  lastNoteAt: z.iso.datetime(),
  /** Notes of the wallet left out of `n` because they hold no complete price after. */
  uncounted: z.number().int().min(0),
  /** Newest publication first. */
  notes: z.array(walletTrackNoteSchema).min(1),
});
export type WalletTrack = z.infer<typeof walletTrackSchema>;

export interface WalletTrackRules {
  /** The rate shows from this many notes. */
  minRateNotes: number;
  /** The quantile of the number of tokens, and of the sold share, above which a wallet reads as a market maker or bot. */
  makerQuantile: number;
}

export interface WalletTrackReport {
  wallets: WalletTrack[];
  /** The cuts the split used, computed from the wallets read. */
  cuts: { tokenCount: number; soldShare: number | null };
  minRateNotes: number;
}

/** The value at or above which `share` of the values lie below it (nearest rank). Undefined for no values. */
function quantile(values: readonly number[], share: number): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1))];
}

const netOf = (event: RepeatEvent) => event.usd - (event.soldUsd ?? 0);

/** Wallets with a rate first, by rate then by the number of notes; the rest by the number of notes. */
export function byWalletTrack(a: WalletTrack, b: WalletTrack): number {
  if ((a.rate === null) !== (b.rate === null)) return a.rate === null ? 1 : -1;
  return (
    (b.rate ?? 0) - (a.rate ?? 0) ||
    b.n - a.n ||
    b.lastNoteAt.localeCompare(a.lastNoteAt) ||
    a.wallet.localeCompare(b.wallet)
  );
}

/**
 * The track record of every wallet that was a top net buyer before at least one note with a complete
 * price after, best first. The split into likely market makers and bots uses cuts computed from all
 * wallets of the notes read: the quantile `makerQuantile` of the number of tokens, and of the share
 * of the bought USD that a wallet sold in the same windows. A wallet above a cut is flagged, so a tie
 * at the cut flags no one; the token cut is never lower than two, so a flagged wallet bought before at least three tokens.
 */
export function walletTrackRecords(
  { byWallet }: Pick<CollectedEvents, 'byWallet'>,
  { minRateNotes, makerQuantile }: WalletTrackRules,
): WalletTrackReport {
  const rows = [...byWallet].map(([wallet, { walletUrl, events }]) => {
    const tokenCount = new Set(events.map((event) => event.mint)).size;
    const withSells = events.filter((event) => event.soldUsd !== undefined);
    const bought = withSells.reduce((sum, event) => sum + event.usd, 0);
    const sold = withSells.reduce((sum, event) => sum + (event.soldUsd ?? 0), 0);
    return {
      wallet,
      walletUrl,
      events,
      tokenCount,
      soldShare: bought > 0 ? sold / bought : undefined,
    };
  });

  const tokenCut = Math.max(
    2,
    quantile(
      rows.map((row) => row.tokenCount),
      makerQuantile,
    ) ?? 2,
  );
  const soldCut = quantile(
    rows.flatMap((row) => (row.soldShare === undefined ? [] : [row.soldShare])),
    makerQuantile,
  );

  const wallets = rows.flatMap(({ wallet, walletUrl, events, tokenCount, soldShare }) => {
    const counted = events
      .filter((event) => event.priceAfterPct !== undefined && netOf(event) > 0)
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    const [newest] = counted;
    if (!newest) return [];
    const notes = counted.map((event) => ({
      id: event.noteId,
      symbol: event.symbol,
      mint: event.mint,
      publishedAt: event.publishedAt,
      netUsd: netOf(event),
      priceAfterPct: event.priceAfterPct ?? 0,
    }));
    const k = notes.filter((note) => note.priceAfterPct > 0).length;
    return [
      {
        wallet,
        walletUrl,
        n: notes.length,
        k,
        rate: notes.length >= minRateNotes ? k / notes.length : null,
        likelyMarketMaker:
          tokenCount > tokenCut ||
          (soldShare !== undefined && soldCut !== undefined && soldShare > soldCut),
        tokenCount,
        ...(soldShare !== undefined && { soldShare }),
        lastNoteAt: newest.publishedAt,
        uncounted: events.length - counted.length,
        notes,
      },
    ];
  });

  return {
    wallets: wallets.sort(byWalletTrack),
    cuts: { tokenCount: tokenCut, soldShare: soldCut ?? null },
    minRateNotes,
  };
}
