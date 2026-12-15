import type { Source } from '../../data-model.ts';
import { entry } from '../../evidence/collect/draft.ts';
import type { FlowAnalysis, FlowFigures } from './analyze.ts';
import { type KeyedDraft, keyed } from './flow-types.ts';

export const holdsTrades = ({ buyCount, sellCount }: FlowFigures) => buyCount + sellCount > 0;

export function figureItems(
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

/**
 * How much was traded in the window against the period before it, when the data holds both and the
 * period before it holds a trade: a ratio of two stored volumes, so a view can show it as a figure.
 */
export function againstItem(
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
