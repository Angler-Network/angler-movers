import { z } from 'zod';
import { sharedTransactionSchema } from './shared-tx.ts';

/** What one wallet bought before the publication of one news item, in the pools of one token. */
const repeatEventSchema = z.object({
  /** The Who knew note that holds the evidence. */
  noteId: z.string(),
  newsId: z.number().int(),
  newsTitle: z.string(),
  /** The language of a title that stays in the post's own language. */
  newsLanguage: z.string().optional(),
  /** Angler's English summary of that post. */
  newsSummary: z.string().optional(),
  /** The post's own title when `newsTitle` is Angler's English translation of it. */
  newsOriginalTitle: z.string().optional(),
  /** The language code of the stored title (`zh`), as the note keeps it. */
  newsLang: z.string().optional(),
  newsUrl: z.httpUrl(),
  symbol: z.string(),
  mint: z.string(),
  publishedAt: z.iso.datetime(),
  /**
   * What the wallet bought in the window, summed over the pools of the token where it is listed as a
   * largest buyer: a pool that does not list it adds nothing. Each pool figure is a stored item of the note.
   */
  usd: z.number(),
  /** The pages of the pool figures `usd` adds up (the source of each), so the sum can be checked. */
  usdSources: z.array(z.httpUrl()),
  /** Its largest single transaction over those pools, with its USD and the explorer page. */
  tx: z.string(),
  txUsd: z.number(),
  txUrl: z.httpUrl(),
  /** A pool is described by its large trades only: `usd` and `txUsd` are then a lower bound. */
  largeTradesOnly: z.boolean(),
  /**
   * The wallet is the signer of its transaction: the note did not read who received the token. Where
   * it did, the wallet is the receiver, and `usd` counts only the transaction that credited it when
   * the signer was another wallet.
   */
  signerOnly: z.boolean(),
  /**
   * What the same wallet sold in the window, in the pools where it is listed: USD and number of
   * sells. Absent in a note stored before they were kept, and where the wallet is a receiver that
   * signed none of the sells.
   */
  soldUsd: z.number().optional(),
  soldCount: z.number().int().optional(),
  /**
   * The change of the lead pool price in the hour after the publication, a stored figure of the note.
   * Absent when the note holds no price after, or one that is not complete.
   */
  priceAfterPct: z.number().optional(),
  /** The window before publication: `<from> to <to>`, ISO. */
  window: z.string(),
  /** The trade data holds the whole window, in every pool the wallet is listed in. */
  covered: z.boolean(),
  /** The note is built from a recording. */
  demo: z.boolean(),
  /** The note was written by an earlier version: its text is hidden, its stored figures are read. */
  earlier: z.boolean(),
});
export type RepeatEvent = z.infer<typeof repeatEventSchema>;

/** The title fields of an event, in the shape `newsTitles` reads. */
export const eventTitles = (event: RepeatEvent) => ({
  title: event.newsTitle,
  originalTitle: event.newsOriginalTitle,
  lang: event.newsLang,
});

export const repeatBuyerSchema = z.object({
  wallet: z.string(),
  walletUrl: z.httpUrl(),
  /**
   * The sum of the event figures, each a sum of stored figures: a lower bound when an event is.
   * Events of one token whose windows overlap hold the same trades and add only their largest figure.
   */
  totalUsd: z.number(),
  /** The events whose figure the total leaves out because their window overlaps another of the same token. */
  folded: z.number().int().min(0),
  /** The transactions that are the evidence under more than one headline of this wallet. */
  shared: z.array(sharedTransactionSchema),
  /** The distinct news items of the events: two or more. */
  newsCount: z.number().int().min(2),
  /** The distinct tokens of the events: a wallet that is a top buyer before many unrelated tokens may be a router or a bot. */
  tokenCount: z.number().int().min(1),
  /** Newest publication first. */
  events: z.array(repeatEventSchema).min(2),
});
export type RepeatBuyer = z.infer<typeof repeatBuyerSchema>;

/** The window one note read, for the view to state what the list is based on. */
const windowReadSchema = z.object({
  noteId: z.string(),
  newsId: z.number().int(),
  symbol: z.string(),
  publishedAt: z.iso.datetime(),
  window: z.string(),
  covered: z.boolean(),
  earlier: z.boolean(),
});
export type WindowRead = z.infer<typeof windowReadSchema>;

export const repeatReportSchema = z.object({
  buyers: z.array(repeatBuyerSchema),
  /** The notes the list is built from, newest first, with the window their data covers. Capped. */
  windows: z.array(windowReadSchema),
  /** Notes read but not in `windows`. */
  windowsOmitted: z.number().int().min(0),
  /** Notes read. */
  notesRead: z.number().int().min(0),
  /** Of the notes read, those written by an earlier version. */
  earlierRead: z.number().int().min(0),
  /** Some note is built from a recording. */
  demo: z.boolean(),
});
export type RepeatReport = z.infer<typeof repeatReportSchema>;
