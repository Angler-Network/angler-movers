import { describe, expect, it } from 'vitest';
import type { Trade } from '../../trades-before-news/index.ts';
import { buildFlowChart, withPrices } from './flow-chart.ts';

const MIN = 60_000;
const PUBLISHED = Date.UTC(2026, 11, 11, 13, 10, 30);
const FROM = Date.UTC(2026, 11, 11, 12, 40);

const trade = (minute: number, kind: Trade['kind'], usd: number, anomalous = false): Trade => ({
  id: `${minute}-${kind}-${usd}`,
  txHash: 'tx',
  at: FROM + minute * MIN + 5_000,
  kind,
  usd,
  wallet: 'w',
  anomalous,
});

const input = {
  trades: [trade(0, 'buy', 10), trade(0, 'buy', 5), trade(29, 'sell', 7), trade(89, 'buy', 3)],
  covered: { from: FROM, to: FROM + 90 * MIN },
  prices: [],
  publishedAt: PUBLISHED,
  windowStart: PUBLISHED - 15 * MIN,
  leadSec: 1_800,
  afterSec: 3_600,
};

describe('buildFlowChart', () => {
  it('sums the USD of each side per whole minute, from 30 minutes before to 60 after', () => {
    const chart = buildFlowChart(input);
    expect(chart.from).toBe(FROM);
    expect(chart.buy).toHaveLength(90);
    expect([chart.buy[0], chart.buy[89], chart.sell[29]]).toEqual([15, 3, 7]);
  });

  it('leaves out an anomalous trade and a trade outside the chart', () => {
    const chart = buildFlowChart({
      ...input,
      trades: [trade(3, 'buy', 99, true), trade(-1, 'buy', 40), trade(90, 'sell', 40)],
    });
    expect([...chart.buy, ...chart.sell].reduce((sum, usd) => sum + usd, 0)).toBe(0);
  });

  it('keeps the range the data covers, so a minute with no data is not drawn as a minute with no trade', () => {
    const partial = buildFlowChart({ ...input, covered: { from: FROM + 10 * MIN, to: PUBLISHED } });
    expect(partial.covered).toEqual({ from: FROM + 10 * MIN, to: PUBLISHED });
    expect(buildFlowChart({ ...input, covered: { from: 0, to: FROM } }).covered).toBeUndefined();
  });

  it('reads the price line again without touching the trades', () => {
    const chart = buildFlowChart(input);
    const read = withPrices({ pool: 'e1', ...chart }, [
      { at: FROM - MIN, usd: 1 },
      { at: FROM + MIN, usd: 2 },
    ]);
    expect(read.price).toEqual([{ at: FROM + MIN, usd: 2 }]);
    expect(read.buy).toEqual(chart.buy);
  });
});
