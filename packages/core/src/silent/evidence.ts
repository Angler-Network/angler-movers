import { type PoolsResponse, sourceOf, type TradesResponse } from '../evidence/coingecko-items.ts';
import { type EvidenceDraft, entry } from '../evidence/draft.ts';
import type { Source } from '../model.ts';
import { NEWS_ENDPOINT } from '../sources/angler/index.ts';
import type { LargeFlow } from './causes.ts';
import { LABELS } from './labels.ts';

const iso = (ms: number) => new Date(ms).toISOString();
const yesNo = (value: boolean) => (value ? 'yes' : 'no');

/**
 * The check has no article to link: its source is the request that was made, without the key. A
 * reader with an Angler key can repeat it and count the items.
 */
export function newsCheckItems(
  window: { from: Date; to: Date },
  count: number,
  queryUrl: string,
  at: string,
): EvidenceDraft[] {
  const source: Source = {
    provider: 'angler',
    url: queryUrl,
    endpoint: NEWS_ENDPOINT,
    fetchedAt: at,
  };
  return [
    ...entry(
      'news_check',
      LABELS.newsWindow,
      `${window.from.toISOString()} to ${window.to.toISOString()}`,
      'text',
      source,
    ),
    ...entry('news_check', LABELS.newsCount, count, 'count', source),
  ];
}

export function newPoolItems(
  createdAt: string,
  response: PoolsResponse,
  poolPage: string,
  at: string,
): EvidenceDraft[] {
  return entry('new_pool', LABELS.poolCreated, createdAt, 'text', sourceOf(response, at, poolPage));
}

export function largeTradeItems(
  flow: LargeFlow,
  thresholdUsd: number,
  response: TradesResponse,
  poolPage: string,
  at: string,
): EvidenceDraft[] {
  const source = sourceOf(response, at, poolPage);
  const item = (label: string, value: number | string, unit: 'usd' | 'count' | 'text') =>
    entry('large_trades', label, value, unit, source);
  return [
    ...item(LABELS.largeThreshold, thresholdUsd, 'usd'),
    ...item(LABELS.largeCount, flow.count, 'count'),
    ...item(LABELS.largeBuyCount, flow.buyCount, 'count'),
    ...item(LABELS.largeSellCount, flow.sellCount, 'count'),
    ...item(LABELS.largeBuyUsd, flow.buyUsd, 'usd'),
    ...item(LABELS.largeSellUsd, flow.sellUsd, 'usd'),
    ...item(LABELS.largeFirst, iso(flow.firstTradeAt), 'text'),
    ...item(LABELS.largeLast, iso(flow.lastTradeAt), 'text'),
    ...item(LABELS.largeCovers, yesNo(flow.coversWindow), 'text'),
  ];
}
