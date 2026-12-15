import type { Source } from '../../data-model.ts';
import { entry, yesNo } from '../../evidence/collect/draft.ts';
import { iso, SEC_PER_HOUR, SEC_PER_MIN } from '../../util/time.ts';
import type { Coverage, FlowAnalysis } from './analyze.ts';
import { type KeyedDraft, keyed } from './flow-types.ts';

const TIME_START = 11;
const TIME_END = 19;

const range = (from: number, to: number) => `${iso(from)} to ${iso(to)}`;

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
export function qualifier(
  scope: string,
  covered: boolean,
  coverage: Coverage,
  windowStart: number,
) {
  if (covered) return scope;
  return endsTooEarly(coverage, windowStart)
    ? `${scope}; partial: data ends ${endText(coverage)}`
    : `${scope}; partial: data from ${range(coverage.from, coverage.to)}`;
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

export function coverageItems(analysis: FlowAnalysis, scope: string, source: Source): KeyedDraft[] {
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
