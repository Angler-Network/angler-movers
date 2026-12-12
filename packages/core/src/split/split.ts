/**
 * How much of a price move happened before a news item was published and how much after, from the
 * candles of one pool. A price at an instant is the close of the last candle that had ended by then:
 * a candle still open at the instant may hold trades made after it. Every price the split names is
 * a stored close, and the shares are computed from those prices only.
 */

/** One candle: its start (epoch ms) and its close in USD. */
export interface Candle {
  at: number;
  close: number;
}

/** A price the split reads: the close, and the end of the candle it closes (epoch ms). */
export interface PriceAt {
  usd: number;
  at: number;
}

export interface SplitInput {
  candles: readonly Candle[];
  /** Length of one candle, ms. */
  candleMs: number;
  /** The move: from this instant to that one, epoch ms. */
  from: number;
  to: number;
  publishedAt: number;
  /** A move smaller than this many percent, up or down, is flat: it is not split. */
  flatPct: number;
}

export type Split =
  | {
      kind: 'split';
      start: PriceAt;
      /** The price at the publication. When the news came out before the move started or after it ended, the start or the end. */
      published: PriceAt;
      end: PriceAt;
      /** Change of the price over the move, percent. */
      changePct: number;
      /** Share of the move before the publication, as a fraction: below 0 or above 1 when the price went the other way first, or past the end. */
      before: number;
      after: number;
      /** The news came out before the move started, or after it ended. */
      outside?: 'before-start' | 'after-end';
    }
  | { kind: 'flat'; start: PriceAt; end: PriceAt; changePct: number }
  | { kind: 'none'; reason: string };

const PCT = 100;

/** The close of the last candle that had ended by `instant`; undefined when none had. */
export function priceAt(
  candles: readonly Candle[],
  candleMs: number,
  instant: number,
): PriceAt | undefined {
  let best: Candle | undefined;
  for (const candle of candles) {
    if (candle.at + candleMs <= instant && (!best || candle.at > best.at)) best = candle;
  }
  return best && best.close > 0 ? { usd: best.close, at: best.at + candleMs } : undefined;
}

/** The first close of a candle that ends after `from` and by `to`; undefined when none does. */
function firstCloseAfter(
  candles: readonly Candle[],
  candleMs: number,
  from: number,
  to: number,
): PriceAt | undefined {
  let best: Candle | undefined;
  for (const candle of candles) {
    const end = candle.at + candleMs;
    if (end > from && end <= to && (!best || candle.at < best.at)) best = candle;
  }
  return best && best.close > 0 ? { usd: best.close, at: best.at + candleMs } : undefined;
}

export function splitMove({
  candles,
  candleMs,
  from,
  to,
  publishedAt,
  flatPct,
}: SplitInput): Split {
  // A pool with no trade just before the move has no close for its start: the move then starts at
  // the first close inside it, and the time of that close says so.
  const start = priceAt(candles, candleMs, from) ?? firstCloseAfter(candles, candleMs, from, to);
  const end = priceAt(candles, candleMs, to);
  if (!start) return { kind: 'none', reason: 'no candle closed during the move' };
  if (!end || end.at <= start.at) {
    return { kind: 'none', reason: 'no candle closed during the move' };
  }
  const changePct = ((end.usd - start.usd) / start.usd) * PCT;
  if (Math.abs(changePct) < flatPct) return { kind: 'flat', start, end, changePct };
  const outside =
    publishedAt <= start.at ? 'before-start' : publishedAt >= end.at ? 'after-end' : undefined;
  const published =
    outside === 'before-start'
      ? start
      : outside === 'after-end'
        ? end
        : (priceAt(candles, candleMs, publishedAt) ?? start);
  const before = (published.usd - start.usd) / (end.usd - start.usd);
  return {
    kind: 'split',
    start,
    published,
    end,
    changePct,
    before,
    after: 1 - before,
    ...(outside && { outside }),
  };
}
