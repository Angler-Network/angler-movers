import { type CallReport, heldOutReports } from '../report/report.ts';
import type { Results } from '../schema/results-schema.ts';
import type { FigureItem } from './call-figures.ts';

type Sentence = { text: string; evidence: string[] };

/** Stores one item and returns its placeholder id; an item already stored under the same label keeps its id. */
export type Store = (item: FigureItem) => string;

const PERIOD_SEPARATOR = ' to ';
const SHARE_PERCENT = 100;
const HUNDREDTH = 100;

/** A share as a percent with two decimals, as the track record page shows it: 0.5763 is 57.63. */
const percent = (share: number) => Math.round(share * SHARE_PERCENT * HUNDREDTH) / HUNDREDTH;

const item = (
  label: string,
  value: number | string,
  unit: FigureItem['unit'],
  kind: FigureItem['kind'] = 'track_record',
): FigureItem => ({ kind, label, value, unit });

/** The better of a call's baselines, as the track record page compares the rate with. */
const bestBaseline = ({ majority, coinFlip }: CallReport) => Math.max(majority, coinFlip);

/** The stored rate of a call and its better baseline; undefined for a call that was never stated. */
function rated(report: CallReport, store: Store): { rate: string; baseline: string } | undefined {
  if (report.rate === null) return undefined;
  return {
    rate: store(
      item(
        `Hit rate of the ${report.kind} call in the held-out backtest`,
        percent(report.rate),
        'pct',
      ),
    ),
    baseline: store(
      item(
        `Best blind guess for the ${report.kind} call in the held-out backtest`,
        percent(bestBaseline(report)),
        'pct',
      ),
    ),
  };
}

/**
 * The two lines that close the calls of a note: how often each call was right on the moves that were
 * tested on moves it had not seen (the held-out backtest), beside the best blind guess, and what the model is. Every figure is a
 * stored item read from the results file, so the note says no more than the file does. A direction
 * the model never stated on those moves says so, with its count.
 */
export function recordSentences(
  results: Results,
  candlesPeriod: string,
  stores: { record: Store; candles: Store },
): Sentence[] {
  const store = stores.record;
  const reports = heldOutReports(results);
  const held = store(item('Past moves the model had not seen', results.test.rows, 'count'));
  const evidence = [held];
  const parts: string[] = [];
  for (const report of reports) {
    const figures = rated(report, store);
    if (figures) {
      parts.push(
        `the ${report.kind} call was right {${figures.rate}} of the time, the best blind guess {${figures.baseline}}`,
      );
      evidence.push(figures.rate, figures.baseline);
    } else if (report.kind === 'direction') {
      const stated = store(
        item('Moves with a stated direction in the held-out backtest', report.called, 'count'),
      );
      if (report.called === 0) {
        parts.push('the model stated no direction on any of them');
      } else {
        parts.push(`the model stated a direction on {${stated}} of them`);
      }
      evidence.push(stated);
    }
  }
  const fitted = store(
    item(
      'Period of the past moves the model learned from and was tested on',
      `${results.train.from}${PERIOD_SEPARATOR}${results.test.to}`,
      'period',
    ),
  );
  const candles = stores.candles(
    item('Period of the pool candles the calls read', candlesPeriod, 'period', 'window'),
  );
  return [
    {
      text: `In a held-out backtest on {${held}} past moves it had not seen, ${parts.join(', ')}.`,
      evidence,
    },
    {
      text: `The model learned from the past moves of {${fitted}}, one market regime. It reads the candles of the pool of {${candles}} and is not advice.`,
      evidence: [fitted, candles],
    },
  ];
}
