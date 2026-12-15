import type { NewsEvent } from '../../arrival/feed/event.ts';
import { foreignTitle, matchPlace, titleLabel } from '../../arrival/subject/translation.ts';
import type { Config } from '../../config/config.ts';
import { anglerSource, sourceOf } from '../../evidence/items/source.ts';
import { candleSeconds } from '../../evidence/items/window.ts';
import type { RelatedSource } from '../../sources/angler/related.ts';
import { type CoingeckoSource, isMissing } from '../../sources/coingecko/index.ts';
import type { TransferSource } from '../../sources/solana/index.ts';
import {
  analyzeFlow,
  type FlowEvidenceContext,
  type KeyedDraft,
  type PoolRef,
  poolFlow,
  rangeSeries,
} from '../../trades-before-news/index.ts';
import { errorName } from '../../util/error-name.ts';
import { iso, MS_PER_SEC } from '../../util/time.ts';
import { buildFlowChart } from '../view/flow-chart.ts';
import type { Chosen } from '../view/sentences/draft-types.ts';
import { type After, afterItems } from './after.ts';
import { groupByReceiver, readReceivers, receiverItems } from './receivers.ts';
import { storedTrades } from './stored-trades.ts';

type ReadSource = Pick<CoingeckoSource, 'tokenPools' | 'tradesRange' | 'ohlcv' | 'poolPageUrl'>;

export interface BuildDeps {
  config: Config;
  source: ReadSource;
  transfers: TransferSource;
  /** Absent where the first publication check is not run. */
  related?: RelatedSource;
  warn: (message: string) => void;
  now: () => number;
}

/** What the arrival reads at once: the token's pools as they are then. */
export interface Prepared {
  refs: PoolRef[];
  tokenPage: { url: string; endpoint: string };
  /** The picture CoinGecko gives the token, kept with the note for its avatar. */
  image?: string;
}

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
  const foreign = foreignTitle(event);
  return [
    keyed(
      'news.title',
      item(titleLabel(event.titleTranslated === true, event.language), event.title, 'text'),
    ),
    ...(foreign?.summary
      ? [
          keyed(
            'news.summary',
            item(
              `Angler's English summary of the post (the post is in ${foreign.language})`,
              foreign.summary,
              'text',
            ),
          ),
        ]
      : []),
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

function flowContext(config: Config, poolPageUrl: string, fetchedAt: string): FlowEvidenceContext {
  const { explorerUrl, explorerAccountPath, explorerTxPath } = config.solana;
  return {
    poolPageUrl,
    explorer: { url: explorerUrl, accountPath: explorerAccountPath, txPath: explorerTxPath },
    analysis: {
      windowSec: config.prenews.windowSec,
      topBuyers: config.prenews.topBuyers,
      minBuyUsd: config.whoKnew.minBuyUsd,
      minBuyShare: config.whoKnew.minBuyShare,
      bot: config.whoKnew.bot,
    },
    againstMinUsd: config.whoKnew.unusualMinUsd,
    fetchedAt,
  };
}

export async function priceAfter(
  pool: string,
  publishedAt: number,
  at: number,
  { config, source, warn }: BuildDeps,
): Promise<After> {
  const { ohlcvTimeframe, ohlcvAggregate, ohlcvMaxCandles, afterHorizonSec, chartLeadSec } =
    config.whoKnew;
  const candleSec = candleSeconds(ohlcvTimeframe, ohlcvAggregate);
  const elapsedSec = Math.max(0, (at - publishedAt) / MS_PER_SEC);
  // News older than its horizon is read back from the end of the horizon: the newest candles of the pool would not reach it.
  const spanSec = Math.min(elapsedSec, afterHorizonSec + candleSec) + chartLeadSec;
  const limit = Math.min(ohlcvMaxCandles, Math.ceil(spanSec / candleSec) + 1);
  const horizonOver = elapsedSec > afterHorizonSec + candleSec;
  try {
    const response = await source.ohlcv(pool, {
      timeframe: ohlcvTimeframe,
      aggregate: ohlcvAggregate,
      limit,
      ...(horizonOver && {
        beforeTimestamp: Math.ceil(publishedAt / MS_PER_SEC + afterHorizonSec + candleSec),
      }),
    });
    return afterItems(response, {
      publishedAt,
      horizonSec: afterHorizonSec,
      candleSec,
      fetchedAt: iso(at),
    });
  } catch (error) {
    if (!isMissing(error)) warn(`whoknew: candles of a pool not read (${errorName(error)})`);
    return { items: [], candles: 0, complete: false, read: false, prices: [] };
  }
}

/** What one note reads from: the moment of publication and of writing, and what was kept or fetched. */
export interface NoteInput {
  event: NewsEvent;
  prepared: Prepared;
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

/**
 * The window and the baseline before the publication, read in one call of the range route. A pool
 * whose trades cannot be read gives no evidence. A rate-limited or missing route is a skip, never a
 * guess.
 */
async function readTrades(ref: PoolRef, { publishedAt, nowMs, deps }: NoteInput, page: string) {
  const { config, source, warn } = deps;
  const windowMs = config.prenews.windowSec * MS_PER_SEC;
  const fromMs = publishedAt - 2 * windowMs;
  try {
    const response = await source.tradesRange(ref.pool, {
      fromSec: Math.floor(fromMs / MS_PER_SEC),
      toSec: Math.ceil(publishedAt / MS_PER_SEC),
    });
    return rangeSeries(response, {
      fromMs,
      toMs: publishedAt,
      indexedUntilMs: nowMs - config.prenews.indexLagSec * MS_PER_SEC,
    });
  } catch (error) {
    if (!isMissing(error)) warn(`whoknew: trades of ${page} not read (${errorName(error)})`);
    return undefined;
  }
}

/** The evidence of one pool, or undefined when its trades could not be read. */
export async function poolEvidence(
  input: NoteInput,
  ref: PoolRef,
  index: number,
): Promise<{ chosen: Chosen; items: KeyedDraft[] } | undefined> {
  const { prepared, deps, publishedAt, nowMs, at } = input;
  const page = deps.source.poolPageUrl(ref.pool);
  const series = await readTrades(ref, input, page);
  if (!series) return undefined;
  const context = flowContext(deps.config, page, at);
  const base = analyzeFlow(series, publishedAt, context.analysis);
  const pool = `p${index}`;
  const after = await priceAfter(ref.pool, publishedAt, nowMs, deps);
  const chart = buildFlowChart({
    trades: series.trades,
    covered: { from: series.from, to: series.to },
    prices: after.prices,
    publishedAt,
    windowStart: base.windowStart,
    leadSec: deps.config.whoKnew.chartLeadSec,
    afterSec: deps.config.whoKnew.afterHorizonSec,
  });
  const { explorerUrl, explorerAccountPath } = deps.config.solana;
  const explorer = { url: explorerUrl, accountPath: explorerAccountPath };
  // Who received the token decides who the buyers are: signers that credited one receiver are one buyer.
  const read = await readReceivers(base.window.largestBuyers, {
    transfers: deps.transfers,
    mint: input.event.mint,
    warn: deps.warn,
    budget: input.receiverBudget,
  });
  const grouped = groupByReceiver(base.window.largestBuyers, read);
  const flow = poolFlow(series, publishedAt, context, {
    ...base,
    window: { ...base.window, largestBuyers: grouped.buyers },
  });
  const receivers = {
    byBuyer: grouped.receivers,
    items: receiverItems(flow, grouped.receivers, { explorer, at }),
  };
  return {
    chosen: {
      pool,
      flow,
      receivers: receivers.byBuyer,
      after: { candles: after.candles, complete: after.complete, read: after.read },
      chart,
      trades: storedTrades(
        series.trades,
        flow.analysis.baselineStart,
        publishedAt,
        deps.config.whoKnew.storedTradesMax,
      ),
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
        keyed(`${pool}.${key}`, draft),
      ),
      ...after.items.map(({ key, draft }) => keyed(`${pool}.${key}`, draft)),
    ],
  };
}
