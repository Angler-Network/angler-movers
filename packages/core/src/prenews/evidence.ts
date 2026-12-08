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
  period: string,
  qualified: string,
  source: Source,
): EvidenceDraft[] {
  const label = (what: string) => `${what} ${period} (${qualified})`;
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
  qualified: string,
  series: Series,
  source: Source,
  { explorer }: FlowEvidenceContext,
): EvidenceDraft[] {
  return figures.largestBuyers.flatMap((buyer, index) => {
    const rank = `Largest buyer before publication ${index + 1} (${qualified})`;
    const wallet = explorerPageUrl(explorer.url, explorer.accountPath, buyer.wallet);
    const tx = explorerPageUrl(explorer.url, explorer.txPath, buyer.txHash);
    return [
      ...entry(
        'trades',
        `${rank}: wallet`,
        buyer.wallet,
        'text',
        explorerSource(series, wallet, 'account'),
      ),
      ...entry('trades', `${rank}: amount bought`, buyer.usd, 'usd', source),
      ...entry(
        'trades',
        `${rank}: largest buy transaction`,
        buyer.txHash,
        'text',
        explorerSource(series, tx, 'tx'),
      ),
    ];
  });
}

function coverageItems(analysis: FlowAnalysis, scope: string, source: Source): EvidenceDraft[] {
  const { coverage, publishedAt, windowStart, baselineStart } = analysis;
  const label = (what: string) => `${what} (${scope})`;
  const time = (ms: number | null) => (ms === null ? null : iso(ms));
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
    ...entry('trades', label('First trade used'), time(coverage.firstTradeAt), 'text', source),
    ...entry('trades', label('Last trade used'), time(coverage.lastTradeAt), 'text', source),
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
  const { coverage } = analysis;
  const source = tradesSource(series, ctx.poolPageUrl);
  const inWindow = qualifier(scope, coverage.windowCovered, coverage);
  const inBaseline = qualifier(scope, coverage.baselineCovered, coverage);
  return [
    ...coverageItems(analysis, scope, source),
    ...figureItems(analysis.window, 'before publication', inWindow, source),
    ...figureItems(analysis.baseline, 'in the baseline window', inBaseline, source),
    ...buyerItems(analysis.window, inWindow, series, source, ctx),
  ];
}

/**
 * Evidence for the flow of one pool before a publication at `publishedAt` (epoch ms): every trade of
 * the buffer, then the large trades alone, which reach further back. The two series are named in
 * every label, so a figure of one is never read as a figure of the other. A series the buffer lacks
 * gives no item.
 */
export function poolFlowItems(
  buffer: PoolBuffer,
  publishedAt: number,
  ctx: FlowEvidenceContext,
): EvidenceDraft[] {
  return [
    ...(buffer.all ? seriesItems(buffer.all, 'all-trades series', publishedAt, ctx) : []),
    ...(buffer.large
      ? seriesItems(
          buffer.large,
          `large-trades series, only trades above ${ctx.largeTradeUsd} USD`,
          publishedAt,
          ctx,
        )
      : []),
  ];
}
