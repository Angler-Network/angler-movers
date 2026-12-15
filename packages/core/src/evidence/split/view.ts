import { z } from 'zod';
import type { Evidence } from '../../data-model.ts';
import { iso } from '../../util/time.ts';
import { readSplits } from './items.ts';
import type { Split } from './split.ts';

/**
 * The split of a move around one news item as plain figures, the same for a page, the JSON route
 * and an MCP tool. Percent shares sum to 100. Every price comes with the time it stands for.
 */
const priceSchema = z.object({ usd: z.number(), at: z.iso.datetime() });

export const splitViewSchema = z.object({
  kind: z.enum(['split', 'flat']),
  /** The news item: its title and when it was published. */
  headline: z.string(),
  publishedAt: z.iso.datetime(),
  start: priceSchema,
  end: priceSchema,
  /** The price at the publication: the close of the last candle before it. Absent for a flat move. */
  published: priceSchema.optional(),
  changePct: z.number(),
  /** Share of the move before and after the publication, percent. Absent for a flat move. */
  beforePct: z.number().optional(),
  afterPct: z.number().optional(),
  /** A move under this change, percent, is flat and not split. */
  flatPct: z.number(),
  /** The candles the prices are closes of. */
  candles: z.string(),
});
export type SplitView = z.infer<typeof splitViewSchema>;

const PCT = 100;
const DECIMALS = 2;
const round = (value: number) => Number(value.toFixed(DECIMALS));
const numberOf = (item: Evidence) => Number(item.value);
const timeOf = (item: Evidence) => String(item.value);

/** The splits a move note or card stores, one per news item; empty when it stores none. */
export function moveSplitViews(evidence: readonly Evidence[], flatPct: number): SplitView[] {
  const { news, candles } = readSplits(evidence);
  const text = candles ? String(candles.value) : 'candles of the top pool';
  return news.map((split) => ({
    kind: 'split',
    headline: String(split.headline.value),
    publishedAt: timeOf(split.publishedAt),
    start: { usd: numberOf(split.start), at: timeOf(split.startAt) },
    end: { usd: numberOf(split.end), at: timeOf(split.endAt) },
    published: { usd: numberOf(split.price), at: timeOf(split.priceAt) },
    changePct: numberOf(split.change),
    beforePct: numberOf(split.before),
    afterPct: numberOf(split.after),
    flatPct,
    candles: text,
  }));
}

/** A split computed from candles (a Who knew note's minute closes) as the same plain figures. */
export function splitView(
  split: Split,
  news: { headline: string; publishedAt: string },
  { flatPct, candles }: { flatPct: number; candles: string },
): SplitView | undefined {
  if (split.kind === 'none') return undefined;
  const base = {
    headline: news.headline,
    publishedAt: news.publishedAt,
    start: { usd: split.start.usd, at: iso(split.start.at) },
    end: { usd: split.end.usd, at: iso(split.end.at) },
    changePct: round(split.changePct),
    flatPct,
    candles,
  };
  return split.kind === 'flat'
    ? { kind: 'flat', ...base }
    : {
        kind: 'split',
        ...base,
        published: { usd: split.published.usd, at: iso(split.published.at) },
        beforePct: round(split.before * PCT),
        afterPct: round(split.after * PCT),
      };
}
