import type { NewsEvent } from '../arrival/event.ts';
import type { Config } from '../config.ts';
import type { Source } from '../model.ts';
import {
  type BufferState,
  type FlowEvidenceContext,
  type KeyedDraft,
  type PoolRef,
  poolFlow,
  type SeriesFlow,
} from '../prenews/index.ts';
import { NEWS_ENDPOINT } from '../sources/angler/index.ts';
import { type CoingeckoSource, isMissing } from '../sources/coingecko/index.ts';
import { afterItems, candleSeconds } from './after.ts';
import { chooseFlow } from './sentences.ts';

const MS_PER_SEC = 1000;

export type ReadSource = Pick<
  CoingeckoSource,
  'tokenPools' | 'trades' | 'largeTrades' | 'ohlcv' | 'poolPageUrl'
>;

export interface BuildDeps {
  config: Config;
  source: ReadSource;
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

export const iso = (ms: number) => new Date(ms).toISOString();
export const keyed = (key: string, draft: KeyedDraft['draft']): KeyedDraft => ({ key, draft });

export function newsItems(event: NewsEvent, at: string): KeyedDraft[] {
  const source = (url: string): Source => ({
    provider: 'angler',
    url,
    endpoint: NEWS_ENDPOINT,
    fetchedAt: at,
    publishedAt: event.publishedAt,
  });
  const item = (label: string, value: string, unit: 'text' | 'time' = 'time') => ({
    kind: 'news' as const,
    label,
    value,
    unit,
    source: source(event.url),
  });
  return [
    keyed('news.title', item('News headline', event.title, 'text')),
    keyed('news.published', item('Time the news was published', event.publishedAt)),
    ...(event.ingestedAt
      ? [keyed('news.ingested', item('Time Angler ingested the news', event.ingestedAt))]
      : []),
  ];
}

function flowContext(config: Config, poolPageUrl: string): FlowEvidenceContext {
  const { explorerUrl, explorerAccountPath, explorerTxPath } = config.solana;
  return {
    poolPageUrl,
    explorer: { url: explorerUrl, accountPath: explorerAccountPath, txPath: explorerTxPath },
    analysis: { windowSec: config.prenews.windowSec, topBuyers: config.prenews.topBuyers },
    largeTradeUsd: config.prenews.largeTradeUsd,
  };
}

async function priceAfter(
  pool: string,
  publishedAt: number,
  at: number,
  { config, source, warn }: BuildDeps,
): Promise<KeyedDraft[]> {
  const { ohlcvTimeframe, ohlcvAggregate, ohlcvMaxCandles, afterWindowSec } = config.whoKnew;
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
      windowSec: afterWindowSec,
      candleSec,
      fetchedAt: iso(at),
    });
  } catch (error) {
    if (!isMissing(error))
      warn(
        `whoknew: candles of a pool not read (${error instanceof Error ? error.name : 'error'})`,
      );
    return [];
  }
}

export type Chosen = { pool: string; flow: SeriesFlow };

/** What one note reads from: the moment of publication and of writing, and what was kept or fetched. */
export interface NoteInput {
  event: NewsEvent;
  prepared: Prepared;
  buffer: BufferState;
  deps: BuildDeps;
  publishedAt: number;
  nowMs: number;
  at: string;
}

export const tokenItem = ({ event, prepared, at }: NoteInput): KeyedDraft =>
  keyed('token.symbol', {
    kind: 'trades',
    label: 'Token',
    value: event.symbol,
    unit: 'text',
    source: {
      provider: 'coingecko',
      url: prepared.tokenPage.url,
      endpoint: prepared.tokenPage.endpoint,
      fetchedAt: at,
    },
  });

/** The evidence of one pool, or undefined when neither the buffer nor the snapshot holds its trades. */
export async function poolEvidence(
  input: NoteInput,
  ref: PoolRef,
  index: number,
): Promise<{ chosen: Chosen; items: KeyedDraft[] } | undefined> {
  const { prepared, buffer, deps, publishedAt, nowMs, at } = input;
  const page = deps.source.poolPageUrl(ref.pool);
  const held = hasTrades(buffer, ref.pool) ? buffer.pools[ref.pool] : prepared.snapshot[ref.pool];
  const flow = held && chooseFlow(poolFlow(held, publishedAt, flowContext(deps.config, page)));
  if (!flow) return undefined;
  const pool = `p${index}`;
  const after = await priceAfter(ref.pool, publishedAt, nowMs, deps);
  return {
    chosen: { pool, flow },
    items: [
      keyed(`${pool}.address`, {
        kind: 'trades',
        label: 'Pool',
        value: ref.pool,
        unit: 'address',
        source: {
          provider: 'coingecko',
          url: page,
          endpoint: prepared.tokenPage.endpoint,
          fetchedAt: at,
        },
      }),
      ...flow.items.map(({ key, draft }) => keyed(`${pool}.${flow.name}.${key}`, draft)),
      ...after.map(({ key, draft }) => keyed(`${pool}.${key}`, draft)),
    ],
  };
}
