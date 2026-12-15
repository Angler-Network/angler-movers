import { describe, expect, it } from 'vitest';
import { type EvidenceDraft, numberEvidence } from '../evidence/draft.ts';
import { NEWS_HEADLINE_LABEL } from '../evidence/news-items.ts';
import { anglerSource } from '../evidence/source.ts';
import { checkGrounding } from '../note/checks/grounding.ts';
import { readSplits, splitItems } from './items.ts';
import { splitSection } from './section.ts';

const MIN = 60_000;
const T0 = Date.parse('2026-12-12T12:00:00Z');
const AT = '2026-12-12T12:10:00.000Z';
const candles = [10, 12, 14, 16.2, 18, 20].map((close, i) => ({ at: T0 + i * MIN, close }));
const read = {
  candles,
  candleMs: MIN,
  response: {
    endpoint: '/onchain/networks/solana/pools/P/ohlcv/minute',
    pageUrl: 'https://example.test/pool',
  },
  text: '1-minute candles of the top pool',
};
const news = (title: string, url: string): EvidenceDraft => ({
  kind: 'news',
  label: NEWS_HEADLINE_LABEL,
  value: title,
  unit: 'text',
  source: anglerSource(url, AT),
});
const drafts = [
  news('Token lists on a new exchange', 'https://news.test/a'),
  news('Team posts an update', 'https://news.test/b'),
];
const published = new Map([
  ['https://news.test/a', new Date(T0 + 4 * MIN + 20_000).toISOString()],
  ['https://news.test/b', new Date(T0 + 5 * MIN).toISOString()],
]);
const window = { from: T0 + MIN, to: T0 + 6 * MIN, at: AT, flatPct: 1 };

describe('the split of a move as stored evidence', () => {
  it('stores the prices and the shares of each news item, reads them back and states them grounded', () => {
    const evidence = numberEvidence(
      [...drafts, ...splitItems(drafts, published, read, window)],
      () => undefined,
    );
    const { news: splits, flat } = readSplits(evidence);
    expect(flat).toBeUndefined();
    expect(
      splits.map((split) => [
        split.headline.value,
        split.before.value,
        split.after.value,
        split.price.value,
      ]),
    ).toEqual([
      ['Token lists on a new exchange', 62, 38, 16.2],
      ['Team posts an update', 80, 20, 18],
    ]);
    const [first] = splits;
    expect([first?.start.value, first?.end.value, first?.change.value]).toEqual([10, 20, 100]);
    expect(first?.price.source.endpoint).toBe(read.response.endpoint);
    expect(first?.publishedAt.source.provider).toBe('angler');

    const section = splitSection(evidence);
    expect(section?.sentences).toHaveLength(3);
    expect(
      checkGrounding(
        { headline: section?.title ?? '', sentences: section?.sentences ?? [] },
        evidence,
      ),
    ).toEqual({ ok: true });
  });

  it('stores a flat move as its change and the rule, with no shares, and says so in words', () => {
    const flatCandles = {
      ...read,
      candles: candles.map((c) => ({ ...c, close: 100 + c.at / 1e15 })),
    };
    const evidence = numberEvidence(
      [...drafts, ...splitItems(drafts, published, flatCandles, window)],
      () => undefined,
    );
    const { news: splits, flat } = readSplits(evidence);
    expect(splits).toEqual([]);
    expect(flat?.rule.value).toBe(1);
    expect(splitSection(evidence)?.sentences[0]?.text).toMatch(
      /too small to split around the news/,
    );
  });

  it('stores nothing for news with no publication time or no candles', () => {
    expect(splitItems(drafts, new Map(), read, window)).toEqual([]);
    expect(splitItems(drafts, published, { ...read, candles: [] }, window)).toEqual([]);
  });

  it('gives no share to a story out before the move started, and nothing when every story is', () => {
    const early = new Map([
      ['https://news.test/a', new Date(T0 - 30 * MIN).toISOString()],
      ['https://news.test/b', new Date(T0 + 5 * MIN).toISOString()],
    ]);
    const evidence = numberEvidence(
      [...drafts, ...splitItems(drafts, early, read, window)],
      () => undefined,
    );
    expect(readSplits(evidence).news.map((split) => split.headline.value)).toEqual([
      'Team posts an update',
    ]);
    const allEarly = new Map([...early].map(([url]) => [url, new Date(T0 - MIN).toISOString()]));
    expect(splitItems(drafts, allEarly, read, window)).toEqual([]);
  });

  it('splits the move around a story that names the token, as around a tagged item', async () => {
    const { NAME_NEWS_PREFIX } = await import('../evidence/name-news.ts');
    const named: EvidenceDraft = {
      ...news('Token named in a story', 'https://news.test/c'),
      label: `${NAME_NEWS_PREFIX}, published during the move`,
    };
    const when = new Map([['https://news.test/c', new Date(T0 + 4 * MIN + 20_000).toISOString()]]);
    const evidence = numberEvidence(
      [named, ...splitItems([named], when, read, window)],
      () => undefined,
    );
    expect(readSplits(evidence).news.map((split) => split.before.value)).toEqual([62]);
  });
});
