import type { BufferState, Series } from '../prenews/index.ts';
import { isSilent, type NewsCheck } from '../silent/decide.ts';

export interface SignalSettings {
  lookbackMs: number;
  minBuyUsd: number;
}

export interface Buy {
  pool: string;
  wallet: string;
  txHash: string;
  at: number;
  usd: number;
}

/** What the buffer holds of one pool for the look-back window: the range its trades are complete for. */
export interface PoolRead {
  pool: string;
  /** Epoch ms. The start is the later of the window start and the start of the buffered data. */
  from: number;
  to: number;
  /** The buffered data reaches back to the start of the look-back window. */
  covered: boolean;
  /** Only the large trades are buffered for this pool: smaller purchases are not seen. */
  largeOnly: boolean;
  endpoint: string;
}

export interface Candidate {
  mint: string;
  reads: PoolRead[];
  buys: Buy[];
}

/** Every trade of the pool when the buffer has them, else only its large trades. */
const seriesOf = (all: Series | undefined, large: Series | undefined) =>
  all ? { series: all, largeOnly: false } : large ? { series: large, largeOnly: true } : undefined;

/**
 * The purchases of watched wallets in the buffered pools, per token. Only the range the buffer is
 * complete for is read: a trade outside it is never counted, and a pool the buffer does not hold
 * gives nothing. Both ends of the range count. Anomalous trades and trades with no wallet are left
 * out.
 */
export function watchedBuys(
  buffer: BufferState,
  wallets: ReadonlySet<string>,
  now: number,
  { lookbackMs, minBuyUsd }: SignalSettings,
): Candidate[] {
  const windowStart = now - lookbackMs;
  const byMint = new Map<string, Candidate>();
  for (const [pool, held] of Object.entries(buffer.pools)) {
    const chosen = seriesOf(held.all, held.large);
    if (!chosen) continue;
    const { series, largeOnly } = chosen;
    const from = Math.max(windowStart, series.from);
    if (series.to < from) continue;
    const buys = series.trades.flatMap((trade) =>
      trade.kind === 'buy' &&
      !trade.anomalous &&
      trade.wallet !== null &&
      wallets.has(trade.wallet) &&
      trade.usd >= minBuyUsd &&
      trade.at >= from &&
      trade.at <= series.to
        ? [{ pool, wallet: trade.wallet, txHash: trade.txHash, at: trade.at, usd: trade.usd }]
        : [],
    );
    if (buys.length === 0) continue;
    const read: PoolRead = {
      pool,
      from,
      to: series.to,
      covered: series.from <= windowStart,
      largeOnly,
      endpoint: series.endpoint,
    };
    const known = byMint.get(held.mint) ?? { mint: held.mint, reads: [], buys: [] };
    known.reads.push(read);
    known.buys.push(...buys);
    byMint.set(held.mint, known);
  }
  return [...byMint.values()];
}

/** A signal needs a purchase of a watched wallet in a buffered pool and a feed that was read and holds no item for the token. */
export function isSignal(candidate: Candidate, check: NewsCheck): boolean {
  return candidate.buys.length > 0 && isSilent(check);
}
