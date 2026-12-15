import type { Source } from '../../data-model.ts';
import { type EvidenceDraft, entry } from '../../evidence/collect/draft.ts';
import { sourceOf } from '../../evidence/items/source.ts';
import { analyzeFlow, type FlowAnalysis } from './analyze.ts';
import { bothWaysItems, buyerItems } from './buyer-items.ts';
import { coverageItems, qualifier } from './coverage-items.ts';
import { againstItem, figureItems, holdsTrades } from './figure-items.ts';
import { type FlowEvidenceContext, keyed, type SeriesFlow } from './flow-types.ts';
import type { Series } from './series.ts';

/** The start of the label of the item that holds the smallest total bought for a wallet to be listed: a view finds the item by it. */
export const MIN_BUY_LABEL = 'Smallest total bought for a wallet to be listed';

const SCOPE = 'all trades of the pool';

/** The figures are the pool's, from the CoinGecko trades range route; `url` is where a reader checks them. */
function tradesSource(series: Series, ctx: FlowEvidenceContext): Source {
  return sourceOf({ endpoint: series.endpoint, pageUrl: ctx.poolPageUrl }, ctx.fetchedAt);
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
