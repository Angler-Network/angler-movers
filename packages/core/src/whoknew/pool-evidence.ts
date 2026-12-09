import type { NewsEvent } from '../arrival/event.ts';
import { matchPlace, titleLabel } from '../arrival/translation.ts';
import type { Config } from '../config.ts';
import { errorName } from '../error-name.ts';
import { anglerSource, sourceOf } from '../evidence/source.ts';
import { candleSeconds } from '../evidence/window.ts';
import {
  type BufferState,
  type FlowEvidenceContext,
  type KeyedDraft,
  type PoolRef,
  poolFlow,
  type SeriesFlow,
} from '../prenews/index.ts';
import { type CoingeckoSource, isMissing } from '../sources/coingecko/index.ts';
import type { TransferSource } from '../sources/solana/index.ts';
import { iso, MS_PER_SEC } from '../time.ts';
import { type After, afterItems } from './after.ts';
import { resolveReceivers } from './receivers.ts';
import { type Chosen, chooseFlow } from './sentences.ts';

type ReadSource = Pick<
  CoingeckoSource,
  'tokenPools' | 'trades' | 'largeTrades' | 'ohlcv' | 'poolPageUrl'
>;

export interface BuildDeps {
  config: Config;
  source: ReadSource;
  transfers: TransferSource;
  warn: (message: string) => void;
  now: () => number;
}

/** What the arrival reads at once, because it cannot be read later: the pools and, for a pool the buffer lacks, one snapshot of its trades. */
export interface Prepared {
  refs: PoolRef[];
  tokenPage: { url: string; endpoint: string };
  snapshot: BufferState['pools'];
}

export const hasTrades = (buffer: BufferState, pool: string) =>
  Boolean(buffer.pools[pool]?.all ?? buffer.pools[pool]?.large);

/** A series of the pool ends before the publication: the buffer was last read too early to hold the end of the window. */
export const endsBefore = (buffer: BufferState, pool: string, publishedAt: number): boolean =>
  [buffer.pools[pool]?.all, buffer.pools[pool]?.large].some(
    (series) => series !== undefined && series.to < publishedAt,
  );

/** How much of the window the data covers, in milliseconds. */
const coveredMs = ({ analysis: { coverage, windowStart, publishedAt } }: SeriesFlow): number =>
  Math.max(0, Math.min(coverage.to, publishedAt) - Math.max(coverage.from, windowStart));

const keyed = (key: string, draft: KeyedDraft['draft']): KeyedDraft => ({ key, draft });

export function newsItems(event: NewsEvent, at: string): KeyedDraft[] {
  const source = (url: string) => anglerSource(url, at, { publishedAt: event.publishedAt });
  const item = (label: string, value: string, unit: 'text' | 'time' = 'time') => ({
    kind: 'news' as const,
    label,
    value,
    unit,
    source: source(event.url),
  });
  return [
    keyed(
      'news.title',
      item(titleLabel(event.titleTranslated === true, event.language), event.title, 'text'),
    ),
    keyed('news.published', item('Time the news was published', event.publishedAt)),
    ...(event.ingestedAt
      ? [keyed('news.ingested', item('Time Angler ingested the news', event.ingestedAt))]
      : []),
    ...(event.match
      ? [
          keyed('news.tag', item('Coin tag Angler gave the news', event.symbol, 'text')),
          ...(event.coinName
            ? [keyed('news.coin', item('Coin Angler names for the tag', event.coinName, 'text'))]
            : []),
          keyed(
            'news.match',
            item(
              `The ${event.match.kind} of the coin stands in ${matchPlace(event.match)}`,
              event.match.quote,
              'text',
            ),
          ),
        ]
      : []),
  ];
}

function flowContext(config: Config, poolPageUrl: string): FlowEvidenceContext {
  const { explorerUrl, explorerAccountPath, explorerTxPath } = config.solana;
  return {
    poolPageUrl,
    explorer: { url: explorerUrl, accountPath: explorerAccountPath, txPath: explorerTxPath },
    analysis: {
      windowSec: config.prenews.windowSec,
      topBuyers: config.prenews.topBuyers,
      minBuyUsd: config.whoKnew.minBuyUsd,
    },
    largeTradeUsd: config.prenews.largeTradeUsd,
  };
}

export async function priceAfter(
  pool: string,
  publishedAt: number,
  at: number,
  { config, source, warn }: BuildDeps,
): Promise<After> {
  const { ohlcvTimeframe, ohlcvAggregate, ohlcvMaxCandles, afterHorizonSec } = config.whoKnew;
  const candleSec = candleSeconds(ohlcvTimeframe, ohlcvAggregate);
  const elapsedSec = Math.max(0, (at - publishedAt) / MS_PER_SEC);
  const limit = Math.min(ohlcvMaxCandles, Math.ceil(elapsedSec / candleSec) + 1);
  try {
    const response = await source.ohlcv(pool, {
      timeframe: ohlcvTimeframe,
      aggregate: ohlcvAggregate,
      limit,
    });
    return afterItems(response, {
      publishedAt,
      horizonSec: afterHorizonSec,
      candleSec,
      fetchedAt: iso(at),
    });
  } catch (error) {
    if (!isMissing(error)) warn(`whoknew: candles of a pool not read (${errorName(error)})`);
    return { items: [], candles: 0, complete: false, read: false };
  }
}

/** What one note reads from: the moment of publication and of writing, and what was kept or fetched. */
export interface NoteInput {
  event: NewsEvent;
  prepared: Prepared;
  buffer: BufferState;
  deps: BuildDeps;
  publishedAt: number;
  nowMs: number;
  at: string;
  /** Transactions the note may still read to find who received the token. */
  receiverBudget: { left: number };
}

export const tokenItem = ({ event, prepared, at }: NoteInput): KeyedDraft =>
  keyed('token.symbol', {
    kind: 'trades',
    label: 'Token',
    value: event.symbol,
    unit: 'text',
    source: sourceOf(
      { endpoint: prepared.tokenPage.endpoint, pageUrl: prepared.tokenPage.url },
      at,
    ),
  });

/** The evidence of one pool, or undefined when neither the buffer nor the snapshot holds its trades. */
export async function poolEvidence(
  input: NoteInput,
  ref: PoolRef,
  index: number,
): Promise<{ chosen: Chosen; items: KeyedDraft[] } | undefined> {
  const { prepared, buffer, deps, publishedAt, nowMs, at } = input;
  const page = deps.source.poolPageUrl(ref.pool);
  // The read taken at arrival covers more when the buffer ended before the publication; the buffer wins a tie.
  const flows = [
    hasTrades(buffer, ref.pool) ? buffer.pools[ref.pool] : undefined,
    prepared.snapshot[ref.pool],
  ].flatMap((held) => {
    const flow = held && chooseFlow(poolFlow(held, publishedAt, flowContext(deps.config, page)));
    return flow ? [flow] : [];
  });
  const flow = flows.reduce<SeriesFlow | undefined>(
    (best, next) => (best === undefined || coveredMs(next) > coveredMs(best) ? next : best),
    undefined,
  );
  if (!flow) return undefined;
  const pool = `p${index}`;
  const after = await priceAfter(ref.pool, publishedAt, nowMs, deps);
  const { explorerUrl, explorerAccountPath } = deps.config.solana;
  const receivers = await resolveReceivers(flow, {
    transfers: deps.transfers,
    mint: input.event.mint,
    explorer: { url: explorerUrl, accountPath: explorerAccountPath },
    at,
    warn: deps.warn,
    budget: input.receiverBudget,
  });
  return {
    chosen: {
      pool,
      flow,
      receivers: receivers.byBuyer,
      after: { candles: after.candles, complete: after.complete, read: after.read },
    },
    items: [
      keyed(`${pool}.address`, {
        kind: 'trades',
        label: 'Pool',
        value: ref.pool,
        unit: 'address',
        source: sourceOf({ endpoint: prepared.tokenPage.endpoint, pageUrl: page }, at),
      }),
      ...[...flow.items, ...receivers.items].map(({ key, draft }) =>
        keyed(`${pool}.${flow.name}.${key}`, draft),
      ),
      ...after.items.map(({ key, draft }) => keyed(`${pool}.${key}`, draft)),
    ],
  };
}
