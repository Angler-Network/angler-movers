import { z } from 'zod';
import type { Config } from '../config/config.ts';
import { moveSchema, type Note } from '../data-model.ts';
import {
  moveSplitViews,
  splitView,
  splitViewSchema,
  whoKnewSplit,
} from '../evidence/split/index.ts';
import { evidenceById, toPlainText } from '../note/render/placeholders.ts';
import { withoutTrailingSlash } from '../util/net/url.ts';
import { MS_PER_SEC, SEC_PER_MIN } from '../util/time.ts';
import { rankNotes, rankRules } from '../whoknew/analysis/rank.ts';
import { leadPool, numberOf, verdictOf } from '../whoknew/analysis/verdict.ts';
import { type WhoKnewNote, whoKnewNoteSchema } from '../whoknew/note-schema.ts';

/**
 * What an agent reads from a note without the code that builds it: the page of the note, and for a
 * Who knew note the verdict with its figures filled in. Every figure is a stored item of the note;
 * the views add none.
 */

const VERDICT_LABELS = [
  'unusual-buying',
  'unusual-selling',
  'nothing-unusual',
  'not-enough-data',
] as const;

/** The page of a note on the web view, and its address when the base address is known. */
const pageFields = {
  path: z.string().describe('The page of the note on the web view, from its root'),
  // Not httpUrl: a local web view (http://localhost:3000) is a valid base address.
  url: z
    .url({ protocol: /^https?$/ })
    .optional()
    .describe('The full address of the page; absent when no base address is set'),
};

export const whoKnewVerdictSchema = z.object({
  label: z.enum(VERDICT_LABELS),
  text: z
    .string()
    .describe(
      'The verdict sentence with its figures filled in; quote it, do not compute a new figure',
    ),
  bought: z
    .number()
    .nullable()
    .describe('USD bought in the lead pool in the window before publication'),
  sold: z
    .number()
    .nullable()
    .describe('USD sold in the lead pool in the window before publication'),
  wallets: z.number().nullable().describe('Wallets that traded in the lead pool in that window'),
  priceAfterPct: z
    .number()
    .nullable()
    .describe('Change of the pool price after the news, in percent'),
  covered: z.boolean().describe('The trade data holds the whole window before publication'),
});
export type WhoKnewVerdict = z.infer<typeof whoKnewVerdictSchema>;

export const whoKnewSummarySchema = z.object({
  id: z.string(),
  ...pageFields,
  token: whoKnewNoteSchema.shape.token,
  news: whoKnewNoteSchema.shape.news,
  verdict: whoKnewVerdictSchema
    .nullable()
    .describe('Null when no pool of the token holds a trade in the window'),
  demo: z.boolean(),
});
export type WhoKnewSummary = z.infer<typeof whoKnewSummarySchema>;

/** A full Who knew note with the fields of its summary: what an agent quotes and where it links. */
export const whoKnewViewSchema = whoKnewNoteSchema.extend({
  ...pageFields,
  verdict: whoKnewSummarySchema.shape.verdict,
  split: splitViewSchema
    .optional()
    .describe(
      'How much of the move from the window start to the price-after horizon came before the publication and how much after, from the minute closes of the chart',
    ),
});
export type WhoKnewView = z.infer<typeof whoKnewViewSchema>;

/** A move note with its page and the split of the move around each of its news items. */
export const moveViewFields = {
  newsSplit: z
    .array(splitViewSchema)
    .describe('For each news item: how much of the move came before and after it was published'),
};

export const moveSummarySchema = z.object({
  id: z.string(),
  ...pageFields,
  createdAt: z.iso.datetime(),
  demo: z.boolean(),
  move: moveSchema,
  headline: z.string().describe('The headline with its figures filled in'),
});
export type MoveSummary = z.infer<typeof moveSummarySchema>;

type Base = string | undefined;

/** The page and its address: `/who-knew/<id>` or `/notes/<id>`. */
export function pageOf(path: string, base: Base): { path: string; url?: string } {
  return base ? { path, url: `${withoutTrailingSlash(base)}${path}` } : { path };
}

export const whoKnewPath = (id: string) => `/who-knew/${id}`;
export const movePath = (id: string) => `/notes/${id}`;

type Rules = Pick<Config, 'whoKnew' | 'backtest'>;

/** The flat rule of a split: the change the backtest calls a flat hour. */
const flatPctOf = (config: Pick<Config, 'backtest'>) => config.backtest.sizeFlatPct;

/** The split of a Who knew note's move around its publication, from the minute closes of its chart. */
export function whoKnewSplitView(note: WhoKnewNote, config: Rules) {
  const publishedAt = Date.parse(note.news.publishedAt);
  const split = whoKnewSplit(note.chart, {
    publishedAt,
    horizonEnd: publishedAt + config.whoKnew.afterHorizonSec * MS_PER_SEC,
    candleMs: SEC_PER_MIN * MS_PER_SEC,
    flatPct: flatPctOf(config),
  });
  return split
    ? splitView(
        split,
        { headline: note.news.title, publishedAt: note.news.publishedAt },
        {
          flatPct: flatPctOf(config),
          candles: '1-minute closes of the lead pool',
        },
      )
    : undefined;
}

/** Dollars to the cent and percents to two decimals: the precision a page shows; the evidence keeps the stored value. */
const USD_DECIMALS = 2;
const PCT_DECIMALS = 2;
const rounded = (value: number | undefined, decimals: number): number | null =>
  value === undefined ? null : Number(value.toFixed(decimals));

/** The verdict of a note with its text in plain words and the figures it rests on. */
export function whoKnewVerdict(note: WhoKnewNote, config: Rules): WhoKnewVerdict | null {
  const rules = { ratio: config.whoKnew.unusualRatio, minUsd: config.whoKnew.unusualMinUsd };
  const verdict = verdictOf(note, rules);
  if (!verdict) return null;
  const byId = evidenceById(note.evidence);
  const pool = leadPool(note.summary ?? [], byId);
  return {
    label: verdict.label,
    text: toPlainText(verdict.text, byId),
    bought: rounded(numberOf(byId, pool?.buyUsd), USD_DECIMALS),
    sold: rounded(numberOf(byId, pool?.sellUsd), USD_DECIMALS),
    wallets: numberOf(byId, pool?.wallets) ?? null,
    priceAfterPct: rounded(numberOf(byId, pool?.after?.change), PCT_DECIMALS),
    covered: byId.get(pool?.covered ?? '')?.value === 'yes',
  };
}

export function whoKnewSummary(note: WhoKnewNote, config: Rules, base: Base): WhoKnewSummary {
  return {
    id: note.id,
    ...pageOf(whoKnewPath(note.id), base),
    token: note.token,
    news: note.news,
    verdict: whoKnewVerdict(note, config),
    demo: note.demo,
  };
}

export function whoKnewView(note: WhoKnewNote, config: Rules, base: Base): WhoKnewView {
  const split = whoKnewSplitView(note, config);
  return {
    ...note,
    ...pageOf(whoKnewPath(note.id), base),
    verdict: whoKnewVerdict(note, config),
    ...(split && { split }),
  };
}

export function moveSummary(note: Note, base: Base): MoveSummary {
  return {
    id: note.id,
    ...pageOf(movePath(note.id), base),
    createdAt: note.createdAt,
    demo: note.demo,
    move: note.move,
    headline: toPlainText(note.draft.headline, evidenceById(note.evidence)),
  };
}

/** A move note with its page and the split of the move around its news. */
export const moveView = <T extends Note>(
  note: T,
  base: Base,
  config: Pick<Config, 'backtest'>,
) => ({
  ...note,
  ...pageOf(movePath(note.id), base),
  newsSplit: moveSplitViews(note.evidence, flatPctOf(config)),
});

export const whoKnewQuerySchema = z.object({
  sort: z
    .enum(['strongest', 'newest'])
    .default('strongest')
    .describe('strongest: the flow furthest from normal and the largest price change after first'),
  label: z.enum(VERDICT_LABELS).optional().describe('Only notes with this verdict'),
  token: z.string().min(1).optional().describe('Only notes of this token: symbol or Solana mint'),
  since: z.iso.datetime().optional().describe('Only news published at or after this time (ISO)'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0).describe('Notes to skip, for the next page'),
});
export type WhoKnewQuery = z.infer<typeof whoKnewQuerySchema>;

export interface WhoKnewPage {
  notes: WhoKnewSummary[];
  /** Notes that match the query, before `limit` and `offset`. */
  total: number;
  /** The `offset` of the next page; absent on the last page. */
  nextOffset?: number;
}

/** The Who knew notes of a query, as summaries, from the stored notes only. */
export function queryWhoKnew(
  notes: readonly WhoKnewNote[],
  query: WhoKnewQuery,
  config: Rules,
  base: Base,
): WhoKnewPage {
  const token = query.token?.toLowerCase();
  const since = query.since ? Date.parse(query.since) : undefined;
  const ranked = rankNotes(notes, rankRules(config)).filter(
    ({ note, label }) =>
      (query.label === undefined || (label ?? 'not-enough-data') === query.label) &&
      (token === undefined ||
        note.token.mint.toLowerCase() === token ||
        note.token.symbol.toLowerCase() === token) &&
      (since === undefined || Date.parse(note.news.publishedAt) >= since),
  );
  const ordered =
    query.sort === 'strongest'
      ? ranked.map(({ note }) => note)
      : ranked
          .map(({ note }) => note)
          .sort((a, b) => b.news.publishedAt.localeCompare(a.news.publishedAt));
  const end = query.offset + query.limit;
  return {
    notes: ordered.slice(query.offset, end).map((note) => whoKnewSummary(note, config, base)),
    total: ordered.length,
    ...(end < ordered.length && { nextOffset: end }),
  };
}

export const whoKnewPageSchema = z.object({
  notes: z.array(whoKnewSummarySchema),
  total: z.number().int(),
  nextOffset: z.number().int().optional(),
});
