import { z } from 'zod';
import type { Trade } from '../../prenews/index.ts';
import { MS_PER_SEC } from '../../util/time.ts';

const MS_PER_MIN = 60 * MS_PER_SEC;

const evidenceId = z.string().regex(/^e\d+$/);

/**
 * What the flow chart of a note draws, kept as it was read: the USD bought and sold in each minute
 * and the pool price at the close of each minute candle. A minute outside `covered` is a minute the
 * trade data does not hold, which the chart shows as such; it is never a minute with no trade.
 */
export const flowChartSchema = z.object({
  /** The evidence item of the pool address the series belong to. */
  pool: evidenceId,
  /** Start of the first minute, epoch ms. Minute `i` starts at `from + i * 60 000`. */
  from: z.number().int(),
  buy: z.array(z.number().nonnegative()),
  sell: z.array(z.number().nonnegative()),
  /** The range of the chart that the trade data is complete for, epoch ms. Absent when none of it is. */
  covered: z.object({ from: z.number().int(), to: z.number().int() }).optional(),
  /** Close of each minute candle, by the start of the candle in epoch ms. A minute with no trade has no candle. */
  price: z.array(z.object({ at: z.number().int(), usd: z.number().positive() })),
  /** Start of the 15 minutes (the window) before the publication that the chart shades, epoch ms. */
  windowStart: z.number().int(),
});
export type FlowChart = z.infer<typeof flowChartSchema>;

/** The chart before the evidence ids exist: a note gives it its pool once they do. */
export type ChartSeries = Omit<FlowChart, 'pool'>;

export interface ChartInput {
  trades: readonly Trade[];
  /** The range the trades are complete for, epoch ms. */
  covered: { from: number; to: number };
  prices: readonly { at: number; usd: number }[];
  publishedAt: number;
  windowStart: number;
  /** The chart starts this long before the publication and ends this long after it. */
  leadSec: number;
  afterSec: number;
}

/** The candle closes that fall inside the chart. */
export const pricesWithin = (
  from: number,
  to: number,
  prices: readonly { at: number; usd: number }[],
): FlowChart['price'] => prices.filter(({ at }) => at >= from && at < to);

/** The chart with its price line read again; the trades stay as they were. */
export const withPrices = (
  chart: FlowChart,
  prices: readonly { at: number; usd: number }[],
): FlowChart => ({
  ...chart,
  price: pricesWithin(chart.from, chart.from + chart.buy.length * MS_PER_MIN, prices),
});

/** The series for one pool, in whole minutes. Trades the data flags as anomalous are left out, as in the note's figures. */
export function buildFlowChart({
  trades,
  covered,
  prices,
  publishedAt,
  windowStart,
  leadSec,
  afterSec,
}: ChartInput): ChartSeries {
  const from = Math.floor((publishedAt - leadSec * MS_PER_SEC) / MS_PER_MIN) * MS_PER_MIN;
  const to = from + Math.ceil(((leadSec + afterSec) * MS_PER_SEC) / MS_PER_MIN) * MS_PER_MIN;
  const minutes = (to - from) / MS_PER_MIN;
  const buy = new Array<number>(minutes).fill(0);
  const sell = new Array<number>(minutes).fill(0);
  for (const trade of trades) {
    if (trade.anomalous || trade.at < from || trade.at >= to) continue;
    const side = trade.kind === 'buy' ? buy : sell;
    const index = Math.floor((trade.at - from) / MS_PER_MIN);
    side[index] = (side[index] ?? 0) + trade.usd;
  }
  const start = Math.max(from, covered.from);
  const end = Math.min(to, covered.to);
  return {
    from,
    buy,
    sell,
    ...(start < end && { covered: { from: start, to: end } }),
    price: pricesWithin(from, to, prices),
    windowStart,
  };
}
