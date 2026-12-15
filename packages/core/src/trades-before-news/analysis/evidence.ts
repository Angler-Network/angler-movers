import type { Source } from '../../data-model.ts';
import { type EvidenceDraft, entry, yesNo } from '../../evidence/collect/draft.ts';
import { explorerSource, sourceOf } from '../../evidence/items/source.ts';
import { explorerPageUrl } from '../../sources/solana/index.ts';
import { iso, SEC_PER_HOUR, SEC_PER_MIN } from '../../util/time.ts';
import {
  type AnalysisOptions,
  analyzeFlow,
  type Coverage,
  type FlowAnalysis,
  type FlowFigures,
} from './analyze.ts';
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
  /** The period before the window must have had at least this many USD traded for the window to be compared with it. */
  againstMinUsd: number;
  /** When the trades were read, ISO: the fetch time of every figure. */
  fetchedAt: string;
}

/** One item and the role it plays, so a reader of the items never matches on a label. */
export interface KeyedDraft {
  key: string;
  draft: EvidenceDraft;
}

/** The flow of one pool: the analysis and its items. */
export interface SeriesFlow {
  analysis: FlowAnalysis;
  /** What the labels of the window's figures say about their coverage. */
  windowScope: string;
  items: KeyedDraft[];
}

/** The start of the label of the item that holds the smallest total bought for a wallet to be listed: a view finds the item by it. */
export const MIN_BUY_LABEL = 'Smallest total bought for a wallet to be listed';

const keyed = (key: string, drafts: EvidenceDraft[]): KeyedDraft[] =>
  drafts.map((draft) => ({ key, draft }));

const holdsTrades = ({ buyCount, sellCount }: FlowFigures) => buyCount + sellCount > 0;

const TIME_START = 11;
const TIME_END = 19;

const range = (from: number, to: number) => `${iso(from)} to ${iso(to)}`;

/** The figures are the pool's, from the CoinGecko trades range route; `url` is where a reader checks them. */
function tradesSource(series: Series, ctx: FlowEvidenceContext): Source {
  return sourceOf({ endpoint: series.endpoint, pageUrl: ctx.poolPageUrl }, ctx.fetchedAt);
}

const SHORT_GAP_SEC = 2 * SEC_PER_MIN;
const LONG_GAP_SEC = 2 * SEC_PER_HOUR;

/** `at 03:00:58 UTC, 24 s before publication`: how far before the publication the data ends, in the unit that reads best. */
function endText({ to, endGapSec }: Coverage): string {
  const gap =
    endGapSec < SHORT_GAP_SEC
      ? `${endGapSec} s`
      : endGapSec < LONG_GAP_SEC
        ? `${Math.round(endGapSec / SEC_PER_MIN)} min`
        : `${Math.round(endGapSec / SEC_PER_HOUR)} h`;
  return `at ${iso(to).slice(TIME_START, TIME_END)} UTC, ${gap} before publication`;
}

/** The data starts before the window and ends before the publication: its range holds the window and still does not cover it. */
const endsTooEarly = ({ from, endGapSec }: Coverage, windowStart: number) =>
  endGapSec > 0 && from <= windowStart;

/**
 * The label suffix of one series. A period the data does not cover says so and gives why, so a
 * partial figure cannot be read as the full flow: the range the data is complete for, or, when that
 * range holds the window, how long before the publication the data ends.
 */
function qualifier(scope: string, covered: boolean, coverage: Coverage, windowStart: number) {
  if (covered) return scope;
  return endsTooEarly(coverage, windowStart)
    ? `${scope}; partial: data ends ${endText(coverage)}`
    : `${scope}; partial: data from ${range(coverage.from, coverage.to)}`;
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
    ...item('net', 'Net flow, buys minus sells,', figures.buyUsd - figures.sellUsd, 'usd'),
    ...item('buyCount', 'Number of buy trades', figures.buyCount, 'count'),
    ...item('sellCount', 'Number of sell trades', figures.sellCount, 'count'),
    ...item('wallets', 'Number of wallets that traded', figures.wallets, 'count'),
  ];
}

/** The start of the labels of one listed buyer. */
export const buyerRank = (index: number, windowScope: string) =>
  `Largest buyer before publication ${index + 1} (${windowScope})`;

/** The start of the labels of one wallet that bought and sold in the window. */
export const bothWaysRank = (index: number, windowScope: string) =>
  `Wallet that bought and sold before publication ${index + 1} (${windowScope})`;

function buyerItems(
  figures: FlowFigures,
  qualified: string,
  source: Source,
  { explorer, fetchedAt }: FlowEvidenceContext,
): KeyedDraft[] {
  return figures.largestBuyers.flatMap((buyer, index) => {
    const rank = buyerRank(index, qualified);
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
          explorerSource(wallet, 'account', fetchedAt),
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
        `buyer.${index}.soldUsd`,
        entry('trades', `${rank}: amount sold in the same window`, buyer.soldUsd, 'usd', source),
      ),
      ...keyed(
        `buyer.${index}.soldCount`,
        entry(
          'trades',
          `${rank}: number of sells in the same window`,
          buyer.soldCount,
          'count',
          source,
        ),
      ),
      ...keyed(
        `buyer.${index}.tx`,
        entry(
          'trades',
          `${rank}: largest buy transaction`,
          buyer.txHash,
          'address',
          explorerSource(tx, 'tx', fetchedAt),
        ),
      ),
      ...(buyer.trades === undefined
        ? []
        : keyed(
            `buyer.${index}.trades`,
            entry(
              'trades',
              `${rank}: trades of its signer in the window`,
              buyer.trades,
              'count',
              source,
            ),
          )),
      ...(buyer.signs && buyer.signs.length > 0
        ? keyed(
            `buyer.${index}.signs`,
            entry(
              'trades',
              `${rank}: what the trades of its signer show`,
              buyer.signs.join('; '),
              'text',
              source,
            ),
          )
        : []),
      ...((buyer.signers ?? 1) > 1
        ? keyed(
            `buyer.${index}.signers`,
            entry(
              'trades',
              `${rank}: signers that credited it`,
              buyer.signers ?? 1,
              'count',
              source,
            ),
          )
        : []),
    ];
  });
}

function bothWaysItems(
  figures: FlowFigures,
  qualified: string,
  source: Source,
  { explorer, fetchedAt }: FlowEvidenceContext,
): KeyedDraft[] {
  return figures.boughtAndSold.flatMap((buyer, index) => {
    const rank = bothWaysRank(index, qualified);
    const wallet = explorerPageUrl(explorer.url, explorer.accountPath, buyer.wallet);
    const item = (name: string, what: string, value: number, unit: 'usd' | 'count') =>
      keyed(`both.${index}.${name}`, entry('trades', `${rank}: ${what}`, value, unit, source));
    return [
      ...keyed(
        `both.${index}.wallet`,
        entry(
          'trades',
          `${rank}: wallet`,
          buyer.wallet,
          'address',
          explorerSource(wallet, 'account', fetchedAt),
        ),
      ),
      ...item('usd', 'amount bought', buyer.usd, 'usd'),
      ...item('soldUsd', 'amount sold in the same window', buyer.soldUsd, 'usd'),
      ...item('soldCount', 'number of sells in the same window', buyer.soldCount, 'count'),
    ];
  });
}

/** The part of the window that the trade data holds, so a cut read names what it covers and not the window that was asked for. */
function partOfWindow(
  coverage: Coverage,
  windowStart: number,
  publishedAt: number,
  item: (key: string, what: string, value: string | null, unit: 'period') => KeyedDraft[],
): KeyedDraft[] {
  const from = Math.max(coverage.from, windowStart);
  const to = Math.min(coverage.to, publishedAt);
  return to > from
    ? item('coveredRange', 'Part of the window the trade data covers', range(from, to), 'period')
    : [];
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
    ...(endsTooEarly(coverage, windowStart)
      ? item(
          'dataEnd',
          'When the trade data ends, compared with the publication',
          endText(coverage),
          'text',
        )
      : []),
    ...(coverage.windowCovered ? [] : partOfWindow(coverage, windowStart, publishedAt, item)),
    ...item('dataStart', 'First moment the trade data covers', iso(coverage.from), 'time'),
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

const SCOPE = 'all trades of the pool';

/**
 * How much was traded in the window against the period before it, when the data holds both and the
 * period before it holds a trade: a ratio of two stored volumes, so a view can show it as a figure.
 */
function againstItem(
  analysis: FlowAnalysis,
  qualified: string,
  source: Source,
  minUsd: number,
): KeyedDraft[] {
  const { window, baseline, coverage } = analysis;
  const before = baseline.buyUsd + baseline.sellUsd;
  // A period with next to nothing traded is no normal to compare with: the ratio would only be large.
  if (!coverage.windowCovered || !coverage.baselineCovered || before < minUsd) return [];
  return keyed(
    'window.against',
    entry(
      'trades',
      `Volume traded before publication against the period before it (${qualified})`,
      (window.buyUsd + window.sellUsd) / before,
      'times',
      source,
    ),
  );
}

function seriesFlow(
  series: Series,
  publishedAt: number,
  ctx: FlowEvidenceContext,
  prepared?: FlowAnalysis,
): SeriesFlow {
  const scope = SCOPE;
  const analysis = prepared ?? analyzeFlow(series, publishedAt, ctx.analysis);
  const { coverage } = analysis;
  const source = tradesSource(series, ctx);
  const inWindow = qualifier(scope, coverage.windowCovered, coverage, analysis.windowStart);
  const inBaseline = qualifier(scope, coverage.baselineCovered, coverage, analysis.baselineStart);
  return {
    analysis,
    windowScope: inWindow,
    items: [
      ...coverageItems(analysis, scope, source),
      // A period the data does not cover and that holds no trade has no figure: a zero would say "no trades" of a time never read.
      ...(coverage.windowCovered || holdsTrades(analysis.window)
        ? figureItems(analysis.window, 'window', inWindow, source)
        : []),
      ...(coverage.baselineCovered || holdsTrades(analysis.baseline)
        ? figureItems(analysis.baseline, 'baseline', inBaseline, source)
        : []),
      ...againstItem(analysis, inWindow, source, ctx.againstMinUsd),
      ...keyed(
        'buyers.minUsd',
        entry('trades', `${MIN_BUY_LABEL} (${scope})`, analysis.window.minBuyUsd, 'usd', source),
      ),
      ...buyerItems(analysis.window, inWindow, source, ctx),
      ...bothWaysItems(analysis.window, inWindow, source, ctx),
    ],
  };
}

/**
 * The flow of one pool before a publication at `publishedAt` (epoch ms), from the trades of the
 * range read. A range the read did not cover is named in the labels and in the coverage items.
 */
export function poolFlow(
  series: Series,
  publishedAt: number,
  ctx: FlowEvidenceContext,
  prepared?: FlowAnalysis,
): SeriesFlow {
  return seriesFlow(series, publishedAt, ctx, prepared);
}

/** The items of `poolFlow` without their roles. */
export function poolFlowItems(
  series: Series,
  publishedAt: number,
  ctx: FlowEvidenceContext,
): EvidenceDraft[] {
  return poolFlow(series, publishedAt, ctx).items.map((i) => i.draft);
}
