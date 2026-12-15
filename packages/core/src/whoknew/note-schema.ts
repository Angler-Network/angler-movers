import { z } from 'zod';
import { evidenceIdSchema, evidenceSchema, noteDraftSchema } from '../model.ts';
import { formatSchema } from '../store/format.ts';
import { poolTradesSchema } from './analysis/stored-trades.ts';
import { flowChartSchema } from './view/flow-chart.ts';

/** An evidence id: every cell of a summary table is a stored item, never a computed value. */
/** The figures of one pool, as ids of evidence items: what a view shows in tables above the sentences. */
const poolSummarySchema = z.object({
  pool: evidenceIdSchema,
  series: z.enum(['all', 'large']),
  /** The smallest trade of the large-trades series; absent for all trades and in notes stored before it was kept. */
  minTrade: evidenceIdSchema.optional(),
  /** No trade in the data of the window: a view shows one line. It says "no trades" only where `dataFor` is `whole`. */
  empty: z.boolean(),
  /**
   * What the trade data holds of the window: all of it, part of it, or none because it starts after
   * the window starts. Absent in notes stored before it was kept: taken as `whole`.
   */
  dataFor: z.enum(['whole', 'part', 'none']).optional(),
  /** The first moment the trade data covers; kept only when `dataFor` is `none` and the data has a real range (not a recording). */
  dataStart: evidenceIdSchema.optional(),
  /** Why a window the data starts before is still not covered: the data ends before the publication. */
  dataEnd: evidenceIdSchema.optional(),
  window: evidenceIdSchema.optional(),
  /** The part of the window the trade data holds, when it holds only part of it. Absent when the window is covered, when no part is, and in notes stored before it was kept. */
  covers: evidenceIdSchema.optional(),
  covered: evidenceIdSchema.optional(),
  buyUsd: evidenceIdSchema.optional(),
  buyCount: evidenceIdSchema.optional(),
  sellUsd: evidenceIdSchema.optional(),
  sellCount: evidenceIdSchema.optional(),
  wallets: evidenceIdSchema.optional(),
  /** Buys minus sells in the window, and the volume of the window against the period before it (a ratio): the figures of the verdict tiles. Absent in notes stored before they were kept; `against` is absent when the data does not hold both periods. */
  net: evidenceIdSchema.optional(),
  against: evidenceIdSchema.optional(),
  /** The same figures for the period before the window: what the verdict compares with. Absent when the data does not cover it, and in notes stored before it was kept. */
  baseline: z
    .object({
      range: evidenceIdSchema,
      covered: evidenceIdSchema,
      buyUsd: evidenceIdSchema.optional(),
      sellUsd: evidenceIdSchema.optional(),
      net: evidenceIdSchema.optional(),
    })
    .optional(),
  buyers: z.array(
    z.object({
      wallet: evidenceIdSchema,
      usd: evidenceIdSchema,
      tx: evidenceIdSchema,
      /** The USD of that transaction. Absent in notes stored before it was kept. */
      txUsd: evidenceIdSchema.optional(),
      /**
       * The wallet that received the token in that transaction, when the agent read it: the same
       * address as `wallet` or another. Absent when it was not read, and in notes stored before it
       * was: `wallet` is then only the signer.
       */
      receiver: evidenceIdSchema.optional(),
      /** What the signer sold in the same window: USD and number of sells. Absent in notes stored before they were kept. */
      soldUsd: evidenceIdSchema.optional(),
      soldCount: evidenceIdSchema.optional(),
      /** How many signers credited this wallet, when more than one: they are one buyer. */
      signers: evidenceIdSchema.optional(),
      /** Trades of the signer in the window, and what they show of automation (present only when they show something). A buyer with `signs` is listed last and is left out of the repeat early buyers. */
      trades: evidenceIdSchema.optional(),
      signs: evidenceIdSchema.optional(),
    }),
  ),
  /**
   * Wallets that bought and sold in the window, selling as much as they bought or more: they are not
   * buyers before publication and never reach the repeat list. Absent in notes stored before.
   */
  boughtAndSold: z
    .array(
      z.object({
        wallet: evidenceIdSchema,
        usd: evidenceIdSchema,
        soldUsd: evidenceIdSchema,
        soldCount: evidenceIdSchema,
      }),
    )
    .optional(),
  after: z
    .object({
      /** The horizon and whether it had passed when the candles were read. Absent in notes stored before they were kept. */
      horizon: evidenceIdSchema.optional(),
      complete: evidenceIdSchema.optional(),
      candles: evidenceIdSchema.optional(),
      range: evidenceIdSchema.optional(),
      open: evidenceIdSchema.optional(),
      close: evidenceIdSchema.optional(),
      change: evidenceIdSchema.optional(),
    })
    .optional(),
});
export type PoolSummary = z.infer<typeof poolSummarySchema>;

const publicationOutcomeSchema = z.enum([
  'after-earlier-coverage',
  'inconclusive',
  'no-earlier-coverage',
]);
export type PublicationOutcome = z.infer<typeof publicationOutcomeSchema>;

/**
 * Whether each listed buyer's largest buy came after an earlier item of the same story, as Angler
 * groups items: the earliest such item, the transaction and the selected news, by their times. The
 * times show an order only, never when anyone learned of the story.
 */
const firstPublicationSchema = z.object({
  /** The time the selected news was published. */
  published: evidenceIdSchema,
  /** How many items Angler groups with the news. Absent when the read failed: every check is then inconclusive. */
  related: evidenceIdSchema.optional(),
  /** The time and title of the earliest of them published before the news. Absent when none was. */
  earliest: evidenceIdSchema.optional(),
  earliestTitle: evidenceIdSchema.optional(),
  checks: z.array(
    z.object({
      pool: evidenceIdSchema,
      wallet: evidenceIdSchema,
      tx: evidenceIdSchema,
      /** The block time of the transaction. Absent when the stored trades do not hold it. */
      at: evidenceIdSchema.optional(),
      outcome: publicationOutcomeSchema,
    }),
  ),
});
export type FirstPublication = z.infer<typeof firstPublicationSchema>;

/**
 * What the agent says about the trades of a token before one news item: one note per news item and
 * token. The agent builds the draft from stored evidence; the model writes none of it. The id is
 * stable (`<news id>-<mint>`), so the same event never makes a second note.
 */
export const whoKnewNoteSchema = z.object({
  id: z.string(),
  news: z.object({
    id: z.number().int(),
    title: z.string(),
    url: z.httpUrl(),
    publishedAt: z.iso.datetime(),
    /** Absent in demo mode: a fixture holds no ingest time. */
    ingestedAt: z.iso.datetime().optional(),
    /** The language of a title that stays in the post's own language ("Chinese"). Absent for English and for a translated title. */
    language: z.string().optional(),
    /** Angler's English summary of a post whose title is in another language. */
    summary: z.string().optional(),
    /** The post's own title when `title` is Angler's English translation of it. Absent in notes stored before it was kept. */
    originalTitle: z.string().optional(),
    /** The language code of the post's own title (`zh`): of `originalTitle` when set, else of `title`. */
    lang: z.string().optional(),
  }),
  token: z.object({ symbol: z.string(), mint: z.string(), image: z.httpUrl().optional() }),
  draft: noteDraftSchema,
  /** Absent in notes stored before the summary existed. */
  summary: z.array(poolSummarySchema).optional(),
  /** The minute-by-minute flow and price of the pool the note leads with. Absent in notes stored before it was kept, and when no pool has trades. */
  chart: flowChartSchema.optional(),
  /** The trades the figures of each pool add up, so a reader can see what a figure is the sum of. Absent in notes stored before they were kept. */
  trades: z.array(poolTradesSchema).optional(),
  /** Why the news is linked to the token: the tag Angler gave, the coin it names, and where the symbol or name stands in the news. Absent when the subject rule was off. */
  why: z
    .object({ tag: evidenceIdSchema, coin: evidenceIdSchema.optional(), match: evidenceIdSchema })
    .optional(),
  /** Indexes of the sentences a short post keeps: the coverage and the limits. */
  brief: z.array(z.number().int().min(0)).optional(),
  /** Absent in notes stored before the check existed and when the related stories were not read (no key, no recording). */
  firstPublication: firstPublicationSchema.optional(),
  evidence: z.array(evidenceSchema),
  /**
   * The price after is measured over a fixed horizon from the publication. `complete` is false when
   * the note was written before the horizon ended: the watcher reads the candles again once, and
   * sets `refreshedAt`. Absent in notes stored before the horizon was kept.
   */
  priceAfter: z
    .object({
      horizonEndsAt: z.iso.datetime(),
      complete: z.boolean(),
      refreshedAt: z.iso.datetime().optional(),
      /** Per pool, the evidence items and sentences of its price after: the part a later read replaces. */
      pools: z
        .array(
          z.object({
            pool: evidenceIdSchema,
            items: z.array(evidenceIdSchema),
            sentences: z.array(z.number().int().min(0)),
          }),
        )
        .optional(),
    })
    .optional(),
  /**
   * The record of the note on chain: the SHA-256 of what the note says before the price after
   * (`noteHash`) in a Solana memo, written when the note was stored. `beforeOutcome` is true when the
   * price after was not yet known then. `unconfirmed` is a memo the cluster took but had not confirmed when the wait ended: it carries its signature. `failed` and `skipped` (the hourly limit) carry none. `at` is the block time when the cluster gave one, else the time of the send.
   * Absent where no key was set.
   */
  commit: z
    .object({
      hash: z.string().regex(/^[0-9a-f]{64}$/),
      at: z.iso.datetime(),
      status: z.enum(['sent', 'unconfirmed', 'failed', 'skipped']),
      signature: z.string().optional(),
      cluster: z.enum(['devnet', 'testnet']).optional(),
      beforeOutcome: z.boolean(),
    })
    .optional(),
  format: formatSchema,
  createdAt: z.iso.datetime(),
  demo: z.boolean(),
});
export type WhoKnewNote = z.infer<typeof whoKnewNoteSchema>;

export const whoKnewNoteId = (newsId: number, mint: string) => `${newsId}-${mint}`;

/** Whether any pool of the note holds a trade in the window. A note stored before the summary existed is taken to. */
export const hasFlow = (note: Pick<WhoKnewNote, 'summary'>) =>
  note.summary === undefined || note.summary.some((pool) => !pool.empty);

/** Newest publication first: the time a card shows. Notes of one news item keep the order of the time they were written. */
export const byPublication = <T extends Pick<WhoKnewNote, 'news' | 'createdAt'>>(
  notes: readonly T[],
): T[] =>
  [...notes].sort(
    (a, b) =>
      Date.parse(b.news.publishedAt) - Date.parse(a.news.publishedAt) ||
      b.createdAt.localeCompare(a.createdAt),
  );

/** The notes with flow first, each group in its order: a visitor sees the examples that show something first. */
export const flowFirst = <T extends Pick<WhoKnewNote, 'summary'>>(notes: readonly T[]): T[] => [
  ...notes.filter(hasFlow),
  ...notes.filter((note) => !hasFlow(note)),
];
