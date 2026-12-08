import type { NewsEvent } from '../arrival/event.ts';
import type { Config } from '../config.ts';
import { topPools } from '../evidence/coingecko-items.ts';
import { numberKeyed } from '../evidence/draft.ts';
import type { Source } from '../model.ts';
import { checkGrounding, describeIssues, UngroundedNoteError } from '../note/index.ts';
import {
  type BufferState,
  type FlowEvidenceContext,
  type KeyedDraft,
  type PoolRef,
  pollOnce,
  poolFlow,
  type SeriesFlow,
} from '../prenews/index.ts';
import { NEWS_ENDPOINT } from '../sources/angler/index.ts';
import { type CoingeckoSource, isMissing } from '../sources/coingecko/index.ts';
import { afterItems, candleSeconds } from './after.ts';
import { type WhoKnewNote, whoKnewNoteId } from './model.ts';
import { buildDraft, chooseFlow } from './sentences.ts';

const MS_PER_SEC = 1000;

type ReadSource = Pick<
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

const hasTrades = (buffer: BufferState, pool: string) =>
  Boolean(buffer.pools[pool]?.all ?? buffer.pools[pool]?.large);

export async function prepare(
  event: NewsEvent,
  buffer: BufferState,
  { config, source, warn, now }: BuildDeps,
): Promise<Prepared> {
  const pools = await source.tokenPools(event.mint);
  const refs = topPools(pools.data.data, event.mint, config.prenews.poolsPerToken).map((pool) => ({
    pool: pool.attributes.address,
    mint: event.mint,
  }));
  const missing = refs.filter(({ pool }) => !hasTrades(buffer, pool));
  const { pools: snapshot } = await pollOnce({ pools: {} }, missing, {
    source,
    config,
    warn,
    now,
  });
  return { refs, tokenPage: { url: pools.pageUrl, endpoint: pools.endpoint }, snapshot };
}

const iso = (ms: number) => new Date(ms).toISOString();
const keyed = (key: string, draft: KeyedDraft['draft']): KeyedDraft => ({ key, draft });

function newsItems(event: NewsEvent, at: string): KeyedDraft[] {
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

/**
 * The note for one news event, from the buffer where it holds the pool and from the arrival's
 * snapshot where it does not. Null when no pool has trade data: a note with nothing to show is not
 * written. Throws if the draft fails the grounding check, which is a bug and never a note.
 */
export async function finish(
  event: NewsEvent,
  prepared: Prepared,
  buffer: BufferState,
  deps: BuildDeps,
): Promise<WhoKnewNote | null> {
  const { config, source } = deps;
  const publishedAt = Date.parse(event.publishedAt);
  const nowMs = deps.now();
  const at = iso(nowMs);
  const items: KeyedDraft[] = [
    ...newsItems(event, at),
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
    }),
  ];
  const chosen: { pool: string; flow: SeriesFlow }[] = [];
  for (const [index, ref] of prepared.refs.entries()) {
    const held = hasTrades(buffer, ref.pool) ? buffer.pools[ref.pool] : prepared.snapshot[ref.pool];
    const flow =
      held &&
      chooseFlow(poolFlow(held, publishedAt, flowContext(config, source.poolPageUrl(ref.pool))));
    if (!flow) continue;
    const pool = `p${index}`;
    chosen.push({ pool, flow });
    const page = source.poolPageUrl(ref.pool);
    items.push(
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
      ...(await priceAfter(ref.pool, publishedAt, nowMs, deps)).map(({ key, draft }) =>
        keyed(`${pool}.${key}`, draft),
      ),
    );
  }
  if (chosen.length === 0) return null;

  const { evidence, ids } = numberKeyed(items, deps.warn);
  // Pools with trades come first: an empty pool is one line and belongs below them.
  const withTrades = (pool: (typeof chosen)[number]) =>
    pool.flow.analysis.window.buyCount + pool.flow.analysis.window.sellCount > 0 ? 0 : 1;
  chosen.sort((a, b) => withTrades(a) - withTrades(b));
  const built = buildDraft({ pools: chosen, demo: config.demoMode }, ids);
  if (!built) return null;
  const { draft, summary, brief } = built;
  const grounding = checkGrounding(draft, evidence);
  if (!grounding.ok) {
    throw new UngroundedNoteError(
      `Who knew note is not grounded:\n${describeIssues(grounding.issues)}`,
    );
  }
  return {
    id: whoKnewNoteId(event.newsId, event.mint),
    news: {
      id: event.newsId,
      title: event.title,
      url: event.url,
      publishedAt: event.publishedAt,
      ...(event.ingestedAt && { ingestedAt: event.ingestedAt }),
    },
    token: { symbol: event.symbol, mint: event.mint },
    draft,
    summary,
    brief,
    evidence,
    createdAt: at,
    demo: config.demoMode,
  };
}
