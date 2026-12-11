import type { FlowChart } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { flowChartData } from './flow-chart-data.ts';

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
    expect(none?.partial).toBe(true);
    expect(
      flowChartData(chart({ price: [], covered: undefined, buy: [], sell: [] }), FROM),
    ).toBeUndefined();
  });
});
