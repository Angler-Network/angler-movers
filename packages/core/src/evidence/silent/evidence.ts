import { NewsNotReadError, type NewsRequest } from '../../sources/angler/index.ts';
import { failureLine } from '../../util/net/failure.ts';
import { iso } from '../../util/time.ts';
import { type EvidenceDraft, entry, yesNo } from '../collect/draft.ts';
import type {
  PoolsResponse,
  TopHoldersResponse,
  TradesResponse,
} from '../items/coingecko-types.ts';
import { holderShare } from '../items/holder-items.ts';
import { anglerSource, sourceOf } from '../items/source.ts';
import type { LargeFlow } from './causes.ts';
import { LABELS } from './labels.ts';

/**
 * The check has no article to link: its page is the public Angler feed, and its endpoint is the API
 * request that was made, without the key. A reader with an Angler key can repeat it and count the items.
 */
export function newsCheckItems(
  window: { from: Date; to: Date },
  count: number,
  request: NewsRequest,
  at: string,
): EvidenceDraft[] {
  const source = anglerSource(request.pageUrl, at, { endpoint: request.endpoint });
  return [
    ...entry(
      'news_check',
      LABELS.newsWindow,
      `${window.from.toISOString()} to ${window.to.toISOString()}`,
      'period',
      source,
    ),
    ...entry('news_check', LABELS.newsCount, count, 'count', source),
  ];
}

/** How many items Angler tags with the token but that the subject rule leaves out of the news of the move. */
export function leftOutItems(count: number, request: NewsRequest, at: string): EvidenceDraft[] {
  const source = anglerSource(request.pageUrl, at, { endpoint: request.endpoint });
  return entry('news_check', LABELS.newsLeftOut, count, 'count', source);
}

/**
 * The Angler feed could not be read (a failed call, or no key): the one fact the note may state
 * about the news, and the reason in one sentence. It links the public feed, like the check does.
 */
export function feedUnreadItems(pageUrl: string, at: string, reason: string): EvidenceDraft[] {
  const source = anglerSource(pageUrl, at);
  return [
    ...entry('news_check', LABELS.feedRead, 'no', 'text', source),
    ...entry('news_check', LABELS.feedUnreadReason, reason, 'text', source),
  ];
}

/** The reason as a public page may show it: the service and the status, never a setting or a key. */
export function unreadReason(error: unknown): string {
  if (error instanceof NewsNotReadError) return 'No Angler key is set on this instance.';
  return failureLine(error, { fix: false }) ?? 'Angler answered in a form that could not be read.';
}

/** The creation time and the reserve now: a reader sees how large the pool is, not only that it exists. */
export function newPoolItems(
  pool: { createdAt: string; reserveUsd: number | null },
  response: PoolsResponse,
  poolPage: string,
  at: string,
): EvidenceDraft[] {
  const source = sourceOf(response, at, poolPage);
  return [
    ...entry('new_pool', LABELS.poolCreated, pool.createdAt, 'time', source),
    ...entry('new_pool', LABELS.poolReserve, pool.reserveUsd, 'usd', source),
  ];
}

export function largeTradeItems(
  flow: LargeFlow,
  thresholdUsd: number,
  response: TradesResponse,
  poolPage: string,
  at: string,
): EvidenceDraft[] {
  const source = sourceOf(response, at, poolPage);
  const item = (label: string, value: number | string, unit: 'usd' | 'count' | 'time' | 'text') =>
    entry('large_trades', label, value, unit, source);
  return [
    ...item(LABELS.largeThreshold, thresholdUsd, 'usd'),
    ...item(LABELS.largeCount, flow.count, 'count'),
    ...item(LABELS.largeBuyCount, flow.buyCount, 'count'),
    ...item(LABELS.largeSellCount, flow.sellCount, 'count'),
    ...item(LABELS.largeBuyUsd, flow.buyUsd, 'usd'),
    ...item(LABELS.largeSellUsd, flow.sellUsd, 'usd'),
    ...item(LABELS.largeFirst, iso(flow.firstTradeAt), 'time'),
    ...item(LABELS.largeLast, iso(flow.lastTradeAt), 'time'),
    ...item(LABELS.largeCovers, yesNo(flow.coversWindow), 'text'),
  ];
}

/** The top holders as a candidate, whatever their share: the section states it and the reader judges it. */
export function holderConcentrationItems(
  response: TopHoldersResponse,
  at: string,
): EvidenceDraft[] {
  const held = holderShare(response);
  if (!held) return [];
  const source = sourceOf(response, at);
  return [
    ...entry('holder_concentration', LABELS.holdersCount, held.count, 'count', source),
    ...entry('holder_concentration', LABELS.holdersShare, held.sharePct, 'pct', source),
  ];
}
