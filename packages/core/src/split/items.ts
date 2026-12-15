import type { EvidenceDraft } from '../evidence/draft.ts';
import { entry } from '../evidence/draft.ts';
import { NAME_NEWS_PREFIX } from '../evidence/name-news.ts';
import { NEWS_HEADLINE_LABEL } from '../evidence/news-items.ts';
import { sourceOf } from '../evidence/source.ts';
import type { Evidence, Source } from '../model.ts';
import { iso } from '../util/time.ts';
import { type Candle, type Split, splitMove } from './split.ts';

/**
 * The split of a move around each news item, as stored evidence: the prices it reads (each a close
 * of the pool's candles, with the time it stands for), the change and the two shares. The figures
 * are computed by `splitMove` from those prices; the model writes none of them.
 */

export const SPLIT_KIND = 'news_split' as const;

/** A news item a move is split around: one tagged with the coin, or a story that names it. */
const isNewsItem = (label: string) =>
  label === NEWS_HEADLINE_LABEL || label.startsWith(NAME_NEWS_PREFIX);

export const SPLIT_LABELS = {
  start: 'Price of the top pool at the start of the move (close of the last candle before it)',
  startAt: 'Time the start price stands for',
  end: 'Price of the top pool at the end of the move (close of the last candle before it)',
  endAt: 'Time the end price stands for',
  change: 'Change of the top pool price over the move, from these candles',
  flat: 'Change under which a move is flat and not split around the news',
  candles: 'Candles the split is read from',
} as const;

/** Per news item, the labels hold its headline: that is how a reader finds the items of one item. */
export const splitNewsLabels = (headline: string) => ({
  publishedAt: `Time the news was published: ${headline}`,
  price: `Price of the top pool when the news was published (close of the last candle before it): ${headline}`,
  priceAt: `Time that price stands for: ${headline}`,
  before: `Share of the move before the news: ${headline}`,
  after: `Share of the move after the news: ${headline}`,
});

const PCT = 100;
const DECIMALS = 2;
const round = (value: number) => Number(value.toFixed(DECIMALS));

export interface SplitCandles {
  candles: readonly Candle[];
  candleMs: number;
  /** The read the candles come from: its page and route are the source of every price. */
  response: { endpoint: string; pageUrl: string };
  /** Text of the candles, for example "1-minute candles of the top pool". */
  text: string;
}

/**
 * The items of the split of one move window around each news item of the evidence. Only news with a
 * known publication time is split. A flat move gives the change and the flat rule, no shares.
 */
export function splitItems(
  news: readonly EvidenceDraft[],
  /** When each article was published, by its address. */
  published: ReadonlyMap<string, string>,
  { candles, candleMs, response, text }: SplitCandles,
  { from, to, at, flatPct }: { from: number; to: number; at: string; flatPct: number },
): EvidenceDraft[] {
  const dated = news.flatMap((item) => {
    const at = published.get(item.source.url);
    return item.kind === 'news' && isNewsItem(item.label) && at
      ? [{ ...item, source: { ...item.source, publishedAt: at } }]
      : [];
  });
  if (dated.length === 0) return [];
  const source: Source = sourceOf(response, at);
  const item = (label: string, value: number | string, unit: Evidence['unit'], from = source) =>
    entry(SPLIT_KIND, label, value, unit, from);
  const splits = dated.map((news) => ({
    news,
    split: splitMove({
      candles,
      candleMs,
      from,
      to,
      publishedAt: Date.parse(news.source.publishedAt ?? ''),
      flatPct,
    }),
  }));
  const first = splits.find(({ split }) => split.kind !== 'none')?.split;
  if (!first || first.kind === 'none') return [];
  // A story out before the move started has no share of it: the whole move came after it by definition.
  const shown = splits.filter(
    ({ split }) => split.kind === 'split' && split.outside !== 'before-start',
  );
  if (first.kind === 'split' && shown.length === 0) return [];
  const shared = [
    ...item(SPLIT_LABELS.candles, text, 'text'),
    ...item(SPLIT_LABELS.start, first.start.usd, 'usd'),
    ...item(SPLIT_LABELS.startAt, iso(first.start.at), 'time'),
    ...item(SPLIT_LABELS.end, first.end.usd, 'usd'),
    ...item(SPLIT_LABELS.endAt, iso(first.end.at), 'time'),
    ...item(SPLIT_LABELS.change, round(first.changePct), 'pct'),
  ];
  if (first.kind === 'flat') return [...shared, ...item(SPLIT_LABELS.flat, flatPct, 'pct')];
  return [
    ...shared,
    ...shown.flatMap(({ news, split }) => {
      if (split.kind !== 'split') return [];
      const labels = splitNewsLabels(String(news.value));
      return [
        ...item(labels.publishedAt, news.source.publishedAt ?? '', 'time', news.source),
        ...item(labels.price, split.published.usd, 'usd'),
        ...item(labels.priceAt, iso(split.published.at), 'time'),
        ...item(labels.before, round(split.before * PCT), 'pct'),
        ...item(labels.after, round(split.after * PCT), 'pct'),
      ];
    }),
  ];
}

/** One news item of a move with the split of the move around it, read from stored items. */
export interface NewsSplit {
  headline: Evidence;
  publishedAt: Evidence;
  start: Evidence;
  startAt: Evidence;
  price: Evidence;
  priceAt: Evidence;
  end: Evidence;
  endAt: Evidence;
  change: Evidence;
  before: Evidence;
  after: Evidence;
}

export interface MoveSplits {
  /** Each news item with its split. */
  news: NewsSplit[];
  /** Set when the move was too small to split: its change and the rule. */
  flat?: { change: Evidence; rule: Evidence };
  candles?: Evidence;
}

/** The splits a note or a card stores; empty when it stores none (a note written before them). */
export function readSplits(evidence: readonly Evidence[]): MoveSplits {
  const find = (label: string) =>
    evidence.find((item) => item.kind === SPLIT_KIND && item.label === label);
  const start = find(SPLIT_LABELS.start);
  const startAt = find(SPLIT_LABELS.startAt);
  const end = find(SPLIT_LABELS.end);
  const endAt = find(SPLIT_LABELS.endAt);
  const change = find(SPLIT_LABELS.change);
  const candles = find(SPLIT_LABELS.candles);
  const rule = find(SPLIT_LABELS.flat);
  if (!start || !startAt || !end || !endAt || !change) return { news: [] };
  if (rule) return { news: [], flat: { change, rule }, ...(candles && { candles }) };
  const news = evidence.flatMap((headline): NewsSplit[] => {
    if (headline.kind !== 'news' || !isNewsItem(headline.label)) return [];
    const labels = splitNewsLabels(String(headline.value));
    const publishedAt = find(labels.publishedAt);
    const price = find(labels.price);
    const priceAt = find(labels.priceAt);
    const before = find(labels.before);
    const after = find(labels.after);
    return publishedAt && price && priceAt && before && after
      ? [
          {
            headline,
            publishedAt,
            start,
            startAt,
            price,
            priceAt,
            end,
            endAt,
            change,
            before,
            after,
          },
        ]
      : [];
  });
  return { news, ...(candles && { candles }) };
}

/** The split of a Who knew note: its lead pool's minute closes, from the window start to the horizon end. */
export function whoKnewSplit(
  chart: { price: readonly { at: number; usd: number }[]; windowStart: number } | undefined,
  {
    publishedAt,
    horizonEnd,
    candleMs,
    flatPct,
  }: { publishedAt: number; horizonEnd: number; candleMs: number; flatPct: number },
): Split | undefined {
  if (!chart || chart.price.length === 0) return undefined;
  return splitMove({
    candles: chart.price.map(({ at, usd }) => ({ at, close: usd })),
    candleMs,
    from: chart.windowStart,
    to: horizonEnd,
    publishedAt,
    flatPct,
  });
}
