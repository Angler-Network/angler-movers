import { type EvidenceDraft, entry } from '../evidence/draft.ts';
import type { Source } from '../model.ts';
import { explorerPageUrl } from '../sources/solana/index.ts';
import {
  type AnalysisOptions,
  analyzeFlow,
  type Coverage,
  type FlowAnalysis,
  type FlowFigures,
} from './analyze.ts';
import type { PoolBuffer } from './buffer-file.ts';
import type { Series } from './series.ts';

export interface ExplorerPaths {
  url: string;
  accountPath: string;
  txPath: string;
}

export interface FlowEvidenceContext {
  /** Public page of the pool, where a reader can check its trades. */
  poolPageUrl: string;
  explorer: ExplorerPaths;
  analysis: AnalysisOptions;
  largeTradeUsd: number;
}

/** One item and the role it plays, so a reader of the items never matches on a label. */
export interface KeyedDraft {
  key: string;
  draft: EvidenceDraft;
}

export type SeriesName = 'all' | 'large';

/** The flow of one series: the analysis and its items. */
export interface SeriesFlow {
  name: SeriesName;
  analysis: FlowAnalysis;
  items: KeyedDraft[];
}

const keyed = (key: string, drafts: EvidenceDraft[]): KeyedDraft[] =>
  drafts.map((draft) => ({ key, draft }));

const iso = (ms: number) => new Date(ms).toISOString();
const yesNo = (value: boolean) => (value ? 'yes' : 'no');
const range = (from: number, to: number) => `${iso(from)} to ${iso(to)}`;

/** The figures are the pool's, from the Coingecko trades route; `url` is where a reader checks them. */
function tradesSource(series: Series, url: string): Source {
  return { provider: 'coingecko', url, endpoint: series.endpoint, fetchedAt: iso(series.to) };
}

/** A wallet or a transaction: the explorer is where a reader checks it onchain. */
function explorerSource(series: Series, url: string, page: 'account' | 'tx'): Source {
  return {
    provider: 'solana',
    url,
    endpoint: `solana:explorer/${page}`,
    fetchedAt: iso(series.to),
  };
}

/**
 * The label suffix of one series. A period the data does not cover says so and gives the range the
 * data is complete for, so a partial figure cannot be read as the full flow.
 */
function qualifier(scope: string, covered: boolean, { from, to }: Coverage): string {
  return covered ? scope : `${scope}; partial: data from ${range(from, to)}`;
}

function figureItems(
  figures: FlowFigures,
  period: 'window' | 'baseline',
  qualified: string,
  source: Source,
): KeyedDraft[] {
  const when = period === 'window' ? 'before publication' : 'in the baseline window';
  const label = (what: string) => `${what} ${when} (${qualified})`;
  const item = (name: string, what: string, value: number, unit: 'usd' | 'count') =>
    keyed(`${period}.${name}`, entry('trades', label(what), value, unit, source));
  return [
    ...item('buyUsd', 'Buy volume', figures.buyUsd, 'usd'),
    ...item('sellUsd', 'Sell volume', figures.sellUsd, 'usd'),
    ...item('buyCount', 'Number of buy trades', figures.buyCount, 'count'),
    ...item('sellCount', 'Number of sell trades', figures.sellCount, 'count'),
    ...item('wallets', 'Number of wallets that traded', figures.wallets, 'count'),
  ];
}

function buyerItems(
  figures: FlowFigures,
  qualified: string,
  series: Series,
  source: Source,
  { explorer }: FlowEvidenceContext,
): KeyedDraft[] {
  return figures.largestBuyers.flatMap((buyer, index) => {
    const rank = `Largest buyer before publication ${index + 1} (${qualified})`;
    const wallet = explorerPageUrl(explorer.url, explorer.accountPath, buyer.wallet);
    const tx = explorerPageUrl(explorer.url, explorer.txPath, buyer.txHash);
    return [
      ...keyed(
        `buyer.${index}.wallet`,
        entry(
          'trades',
          `${rank}: wallet`,
          buyer.wallet,
          'address',
          explorerSource(series, wallet, 'account'),
        ),
      ),
      ...keyed(
        `buyer.${index}.usd`,
        entry('trades', `${rank}: amount bought`, buyer.usd, 'usd', source),
      ),
      ...keyed(
        `buyer.${index}.txUsd`,
        entry('trades', `${rank}: amount of its largest buy`, buyer.txUsd, 'usd', source),
      ),
      ...keyed(
        `buyer.${index}.tx`,
        entry(
          'trades',
          `${rank}: largest buy transaction`,
          buyer.txHash,
          'address',
          explorerSource(series, tx, 'tx'),
        ),
      ),
    ];
  });
}

function coverageItems(analysis: FlowAnalysis, scope: string, source: Source): KeyedDraft[] {
  const { coverage, publishedAt, windowStart, baselineStart } = analysis;
  const item = (
    key: string,
    what: string,
    value: string | null,
    unit: 'text' | 'time' | 'period',
  ) => keyed(key, entry('trades', `${what} (${scope})`, value, unit, source));
  const time = (ms: number | null) => (ms === null ? null : iso(ms));
  return [
    ...item('windowRange', 'Window before publication', range(windowStart, publishedAt), 'period'),
    ...item(
      'baselineRange',
      'Baseline window before it',
      range(baselineStart, windowStart),
      'period',
    ),
    ...item(
      'dataRange',
      'Range the trade data is complete for',
      range(coverage.from, coverage.to),
      'period',
    ),
    ...item('firstTrade', 'First trade used', time(coverage.firstTradeAt), 'time'),
    ...item('lastTrade', 'Last trade used', time(coverage.lastTradeAt), 'time'),
    ...item('windowCovered', 'Data covers the whole window', yesNo(coverage.windowCovered), 'text'),
    ...item(
      'baselineCovered',
      'Data covers the whole baseline',
      yesNo(coverage.baselineCovered),
      'text',
    ),
  ];
}

function seriesFlow(
  name: SeriesName,
  series: Series,
  scope: string,
  publishedAt: number,
  ctx: FlowEvidenceContext,
): SeriesFlow {
  const analysis = analyzeFlow(series, publishedAt, ctx.analysis);
  const { coverage } = analysis;
  const source = tradesSource(series, ctx.poolPageUrl);
  const inWindow = qualifier(scope, coverage.windowCovered, coverage);
  const inBaseline = qualifier(scope, coverage.baselineCovered, coverage);
  return {
    name,
    analysis,
    items: [
      ...coverageItems(analysis, scope, source),
      ...figureItems(analysis.window, 'window', inWindow, source),
      ...figureItems(analysis.baseline, 'baseline', inBaseline, source),
      ...buyerItems(analysis.window, inWindow, series, source, ctx),
    ],
  };
}

/**
 * The flow of one pool before a publication at `publishedAt` (epoch ms), one entry per series the
 * buffer holds: every trade of the buffer, then the large trades alone, which reach further back.
 * The two series are named in every label, so a figure of one is never read as a figure of the
 * other.
 */
export function poolFlow(
  buffer: PoolBuffer,
  publishedAt: number,
  ctx: FlowEvidenceContext,
): SeriesFlow[] {
  return [
    ...(buffer.all ? [seriesFlow('all', buffer.all, 'all-trades series', publishedAt, ctx)] : []),
    ...(buffer.large
      ? [
          seriesFlow(
            'large',
            buffer.large,
            `large-trades series, only trades above ${ctx.largeTradeUsd} USD`,
            publishedAt,
            ctx,
          ),
        ]
      : []),
  ];
}

/** The items of `poolFlow` without their roles. */
export function poolFlowItems(
  buffer: PoolBuffer,
  publishedAt: number,
  ctx: FlowEvidenceContext,
): EvidenceDraft[] {
  return poolFlow(buffer, publishedAt, ctx).flatMap((flow) => flow.items.map((i) => i.draft));
}
