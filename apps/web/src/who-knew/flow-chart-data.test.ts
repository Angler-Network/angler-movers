import type { Evidence, FlowChart, PoolSummary } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { flowChartData, noChartText } from './flow-chart-data.ts';

const MIN = 60_000;
const FROM = Date.UTC(2026, 11, 11, 12, 40);
const chart = (over: Partial<FlowChart> = {}): FlowChart => ({
  pool: 'e1',
  from: FROM,
  buy: Array.from({ length: 90 }, (_, i) => (i === 10 || i === 80 ? 5 : 0)),
  sell: Array.from({ length: 90 }, (_, i) => (i === 11 ? 2 : 0)),
  covered: { from: FROM + 5 * MIN, to: FROM + 60 * MIN },
  price: [
    { at: FROM + 8 * MIN, usd: 1 },
    { at: FROM + 12 * MIN, usd: 2 },
  ],
  windowStart: FROM + 15 * MIN,
  ...over,
});

describe('flowChartData', () => {
  it('holds the last close through a minute with no candle and draws each stored trade minute', () => {
    const data = flowChartData(chart(), FROM + 30 * MIN);
    expect(data?.bars.map((bar) => bar.close).slice(0, 9)).toEqual([1, 1, 1, 1, 1, 1, 1, 2, 2]);
    expect(data?.buys.map((point) => point.time)).toEqual([FROM + 10 * MIN, FROM + 80 * MIN]);
    expect(data?.sells).toEqual([{ time: FROM + 11 * MIN, value: -2 }]);
  });

  it('says when there is no candle, and draws nothing when there is no candle and no covered minute', () => {
    expect(flowChartData(chart({ price: [] }), FROM)?.noPrice).toBe(true);
    const none = flowChartData(chart({ price: [], covered: undefined }), FROM);
    expect(none?.buys).toHaveLength(2);
    expect(none?.coverage).toBe('part');
    expect(
      flowChartData(chart({ price: [], covered: undefined, buy: [], sell: [] }), FROM),
    ).toBeUndefined();
  });
});

describe('coverage', () => {
  const published = FROM + 30 * MIN;
  it.each([
    ['whole', { from: FROM + 1_000, to: FROM + 90 * MIN }],
    ['before', { from: FROM + 1_000, to: published }],
    ['part', { from: FROM + 10 * MIN, to: published }],
    ['part', { from: FROM, to: FROM + 40 * MIN }],
  ] as const)('is %s for %j', (coverage, covered) => {
    expect(flowChartData(chart({ covered }), published)?.coverage).toBe(coverage);
  });
});

describe('the reason a note shows no chart', () => {
  const window = {
    id: 'e9',
    kind: 'trades',
    label: 'Window before publication',
    value: '2026-12-12T02:01:33.000Z to 2026-12-12T02:16:33.000Z',
    unit: 'period',
    source: {},
  } as Evidence;
  const pool = (over: Partial<PoolSummary>) =>
    ({ pool: 'e8', series: 'all', window: 'e9', buyers: [], ...over }) as PoolSummary;

  // The XBT note of 12 Dec 2026 read every trade of its window and found none, yet said the data was not stored.
  it('says a covered window held no trade, with the window', () => {
    const note = { summary: [pool({ empty: true, dataFor: 'whole' })], evidence: [window] };
    expect(noChartText(note)).toBe(
      'No trades in the window (12 Dec 2026, 02:01 to 02:16 UTC), so there is no chart.',
    );
  });

  it('says the data is not stored only for a note that holds trades but no chart', () => {
    const note = { summary: [pool({ empty: false })], evidence: [window] };
    expect(noChartText(note)).toBe('No chart: the trade data for this pool is not stored.');
  });
});
