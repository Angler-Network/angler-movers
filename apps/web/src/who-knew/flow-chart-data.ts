import type { FlowChart, WhoKnewNote } from '@angler-movers/core';
import { formatValue, noFlowLine } from '../core.ts';
import { MS_PER_MIN } from '../lib/format/time.ts';

export interface ChartBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface ChartPoint {
  time: number;
  value: number;
}

/** What the flow chart draws, from the stored series of a note. */
export interface FlowChartData {
  bars: ChartBar[];
  /** The USD bought in each minute with a buy, positive; the USD sold, negative. */
  buys: ChartPoint[];
  sells: ChartPoint[];
  publishedAt: number;
  windowStart: number;
  /**
   * What the trade data covers of the chart. `whole`: all of it. `before`: from the start of the chart
   * up to the publication, and no trade after it was read. `part`: less, so a minute outside it holds
   * no flow because none was read, not because none was traded.
   */
  coverage: 'whole' | 'before' | 'part';
  /** The chart has no candle to draw a price line from: the price pane is flat and says so. */
  noPrice: boolean;
  price: { low: number; high: number };
}

function coverageOf(
  { covered, from, buy }: FlowChart,
  publishedAt: number,
): FlowChartData['coverage'] {
  // The chart starts on a whole minute and the data on the exact second of the window.
  if (!covered || covered.from > from + MS_PER_MIN) return 'part';
  if (covered.to >= from + buy.length * MS_PER_MIN - MS_PER_MIN) return 'whole';
  return covered.to >= publishedAt - MS_PER_MIN && covered.to <= publishedAt + MS_PER_MIN
    ? 'before'
    : 'part';
}

/**
 * Bars are one per minute, so a flow point always has a bar under it. A minute with no trade has no
 * candle: the line holds the last close, as a candle chart does. Before the first candle it holds the
 * first one. Returns undefined when the note holds neither a candle nor a covered minute.
 */
export function flowChartData(chart: FlowChart, publishedAt: number): FlowChartData | undefined {
  const flowMinutes = chart.buy
    .map((usd, index) =>
      usd > 0 || (chart.sell[index] ?? 0) > 0 ? chart.from + index * MS_PER_MIN : -1,
    )
    .filter((time) => time >= 0);
  const first = chart.price[0];
  const last = chart.price.at(-1);
  const starts = [first?.at, chart.covered?.from, flowMinutes[0]].filter((t) => t !== undefined);
  const ends = [
    last?.at,
    chart.covered && chart.covered.to - MS_PER_MIN,
    flowMinutes.at(-1),
  ].filter((t) => t !== undefined);
  if (starts.length === 0 || ends.length === 0) return undefined;
  const start = Math.floor(Math.min(...starts) / MS_PER_MIN) * MS_PER_MIN;
  const end = Math.floor(Math.max(...ends) / MS_PER_MIN) * MS_PER_MIN;

  const closes = new Map(chart.price.map(({ at, usd }) => [at, usd]));
  const noPrice = chart.price.length === 0;
  let held = first?.usd ?? 1;
  const bars: ChartBar[] = [];
  for (let time = start; time <= end; time += MS_PER_MIN) {
    held = closes.get(time) ?? held;
    bars.push({ time, open: held, high: held, low: held, close: held });
  }

  const points = (series: number[], sign: 1 | -1): ChartPoint[] =>
    series.flatMap((usd, index) => {
      const time = chart.from + index * MS_PER_MIN;
      return usd > 0 && time >= start && time <= end ? [{ time, value: sign * usd }] : [];
    });
  const prices = bars.map((bar) => bar.close);
  return {
    bars,
    buys: points(chart.buy, 1),
    sells: points(chart.sell, -1),
    publishedAt,
    windowStart: chart.windowStart,
    coverage: coverageOf(chart, publishedAt),
    noPrice,
    price: { low: Math.min(...prices), high: Math.max(...prices) },
  };
}

/** Said where a note that holds trades keeps no chart: one stored before the chart was kept. */
const NO_CHART = 'No chart: the trade data for this pool is not stored.';

/**
 * Why a note shows no chart. A window the data covers with no trade in it is a finding, so it is said
 * with the window; "not stored" is left for a note that holds trades but no chart.
 */
export function noChartText(note: Pick<WhoKnewNote, 'summary' | 'evidence'>): string {
  const line = noFlowLine(note);
  if (!line) return NO_CHART;
  const window = note.evidence.find((item) => item.id === note.summary?.[0]?.window);
  return `${line}${window ? ` (${formatValue(window)})` : ''}, so there is no chart.`;
}
