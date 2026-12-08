import { type EvidenceDraft, entry } from '../evidence/draft.ts';
import type { Source } from '../model.ts';
import { explorerPageUrl } from '../sources/solana/index.ts';
import {
  type AnalysisOptions,
  analyzeFlow,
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

const iso = (ms: number) => new Date(ms).toISOString();
const yesNo = (value: boolean) => (value ? 'yes' : 'no');

/** The figures are the pool's, from the Coingecko trades route; `url` is where a reader checks them. */
function sourceOf(series: Series, url: string): Source {
  return { provider: 'coingecko', url, endpoint: series.endpoint, fetchedAt: iso(series.to) };
}

function figureItems(
  figures: FlowFigures,
  period: string,
  scope: string,
  source: Source,
): EvidenceDraft[] {
  const label = (what: string) => `${what} ${period} (${scope})`;
  return [
    ...entry('trades', label('Buy volume'), figures.buyUsd, 'usd', source),
    ...entry('trades', label('Sell volume'), figures.sellUsd, 'usd', source),
    ...entry('trades', label('Number of buy trades'), figures.buyCount, 'count', source),
    ...entry('trades', label('Number of sell trades'), figures.sellCount, 'count', source),
    ...entry('trades', label('Number of wallets that traded'), figures.wallets, 'count', source),
  ];
}

function buyerItems(
  figures: FlowFigures,
  scope: string,
  source: Source,
  { explorer }: FlowEvidenceContext,
): EvidenceDraft[] {
  return figures.largestBuyers.flatMap((buyer, index) => {
    const rank = `Largest buyer before publication ${index + 1} (${scope})`;
    const link = (path: string, id: string): Source => ({
      ...source,
      url: explorerPageUrl(explorer.url, path, id),
    });
    return [
      ...entry(
        'trades',
        `${rank}: wallet`,
        buyer.wallet,
        'text',
        link(explorer.accountPath, buyer.wallet),
      ),
      ...entry('trades', `${rank}: amount bought`, buyer.usd, 'usd', source),
      ...entry(
        'trades',
        `${rank}: largest buy transaction`,
        buyer.txHash,
        'text',
        link(explorer.txPath, buyer.txHash),
      ),
    ];
  });
}

function coverageItems(analysis: FlowAnalysis, scope: string, source: Source): EvidenceDraft[] {
  const { coverage, publishedAt, windowStart, baselineStart } = analysis;
  const label = (what: string) => `${what} (${scope})`;
  const range = (from: number, to: number) => `${iso(from)} to ${iso(to)}`;
  return [
    ...entry(
      'trades',
      label('Window before publication'),
      range(windowStart, publishedAt),
      'text',
      source,
    ),
    ...entry(
      'trades',
      label('Baseline window before it'),
      range(baselineStart, windowStart),
      'text',
      source,
    ),
    ...entry(
      'trades',
      label('Range the trade data is complete for'),
      range(coverage.from, coverage.to),
      'text',
      source,
    ),
    ...entry(
      'trades',
      label('First trade used'),
      coverage.firstTradeAt === null ? null : iso(coverage.firstTradeAt),
      'text',
      source,
    ),
    ...entry(
      'trades',
      label('Last trade used'),
      coverage.lastTradeAt === null ? null : iso(coverage.lastTradeAt),
      'text',
      source,
    ),
    ...entry(
      'trades',
      label('Data covers the whole window'),
      yesNo(coverage.windowCovered),
      'text',
      source,
    ),
    ...entry(
      'trades',
      label('Data covers the whole baseline'),
      yesNo(coverage.baselineCovered),
      'text',
      source,
    ),
  ];
}

function seriesItems(
  series: Series,
  scope: string,
  publishedAt: number,
  ctx: FlowEvidenceContext,
): EvidenceDraft[] {
  const analysis = analyzeFlow(series, publishedAt, ctx.analysis);
  const source = sourceOf(series, ctx.poolPageUrl);
  return [
    ...coverageItems(analysis, scope, source),
    ...figureItems(analysis.window, 'before publication', scope, source),
    ...figureItems(analysis.baseline, 'in the baseline window', scope, source),
    ...buyerItems(analysis.window, scope, source, ctx),
  ];
}

/**
 * Evidence for the flow of one pool before a publication at `publishedAt` (epoch ms): every trade of
 * the buffer, then the large trades alone, which reach further back. A series the buffer lacks gives
 * no item.
 */
export function poolFlowItems(
  buffer: PoolBuffer,
  publishedAt: number,
  ctx: FlowEvidenceContext,
): EvidenceDraft[] {
  return [
    ...(buffer.all ? seriesItems(buffer.all, 'all trades', publishedAt, ctx) : []),
    ...(buffer.large
      ? seriesItems(buffer.large, `trades above ${ctx.largeTradeUsd} USD`, publishedAt, ctx)
      : []),
  ];
}
