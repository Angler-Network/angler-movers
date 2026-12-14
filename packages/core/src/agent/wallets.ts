import { z } from 'zod';
import { type WalletTrack, type WalletTrackReport, walletTrackSchema } from '../whoknew/index.ts';
import { pageOf, whoKnewPath } from './views.ts';

/**
 * The track record of wallets before news, as the JSON routes and the web view show it. Every item is
 * a stored figure of a Who knew note. The wording is the one of the notes: a wallet "bought before
 * the news" and the price "followed" or not; the data does not say why anyone traded.
 */

const SORT_NOTE =
  'Wallets with a rate first (rate, then notes), then the rest by notes. Likely market makers and bots are left out unless asked for.';

export const walletTrackQuerySchema = z.object({
  includeMarketMakers: z
    .stringbool()
    .default(false)
    .describe('Also list the wallets that read as likely market makers or bots'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0).describe('Wallets to skip, for the next page'),
});
export type WalletTrackQuery = z.infer<typeof walletTrackQuerySchema>;

type Base = string | undefined;

/** One wallet with the page of each of its notes. */
const trackViewSchema = walletTrackSchema.extend({
  self: z.string().describe('The JSON of this wallet, from the root'),
  notes: z.array(
    walletTrackSchema.shape.notes.element.extend({
      path: z.string().describe('The Who knew page of the note, from the root'),
      url: z.url({ protocol: /^https?$/ }).optional(),
    }),
  ),
});
export type WalletTrackView = z.infer<typeof trackViewSchema>;
export const walletTrackViewSchema = trackViewSchema;

export const walletTrackPageSchema = z.object({
  wallets: z.array(trackViewSchema),
  /** Wallets that match, before `limit` and `offset`. */
  total: z.number().int(),
  nextOffset: z.number().int().optional(),
  next: z.string().optional().describe('The JSON of the next page; absent on the last page'),
  /** Likely market makers and bots left out of `wallets`. */
  hiddenMarketMakers: z.number().int(),
  minRateNotes: z.number().int().describe('`rate` is given from this many notes'),
  cuts: z
    .object({ tokenCount: z.number().int(), soldShare: z.number().nullable() })
    .describe(
      'The cuts of the market maker split, computed from all wallets read: tokens, and share sold',
    ),
  note: z.string(),
});

export function walletTrackView(track: WalletTrack, base: Base): WalletTrackView {
  return {
    ...track,
    self: `/api/wallets/${track.wallet}`,
    notes: track.notes.map((note) => ({ ...note, ...pageOf(whoKnewPath(note.id), base) })),
  };
}

export function walletTrackPage(
  report: WalletTrackReport,
  query: WalletTrackQuery,
  minNotes: number,
  base: Base,
) {
  const listed = report.wallets.filter((wallet) => wallet.n >= minNotes);
  const shown = query.includeMarketMakers
    ? listed
    : listed.filter((wallet) => !wallet.likelyMarketMaker);
  const rows = shown.slice(query.offset, query.offset + query.limit);
  const nextOffset =
    query.offset + query.limit < shown.length ? query.offset + query.limit : undefined;
  return {
    wallets: rows.map((wallet) => walletTrackView(wallet, base)),
    total: shown.length,
    ...(nextOffset !== undefined && { nextOffset }),
    hiddenMarketMakers: listed.length - shown.length,
    minRateNotes: report.minRateNotes,
    cuts: report.cuts,
    note: SORT_NOTE,
  };
}
