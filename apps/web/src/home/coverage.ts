import type { StatusReport } from '@angler-movers/core';
import { formatCount, plural } from '../core.ts';
import { formatDuration } from '../lib/format/duration.ts';

/**
 * What the agent watches on its own, and what it reads only when asked: two separate statements,
 * so the hero never claims more than the status line shows. The counts are the ones of the status
 * line; with no count (demo mode, a new deploy) the first statement names no number.
 */
export function coverageLines(
  status: Pick<StatusReport, 'tokensWatched' | 'poolsWatched'>,
  { intervalSec, demo }: { intervalSec: number; demo: boolean },
): { watched: string; onDemand: string } {
  const every = formatDuration(intervalSec);
  const tokens = status.tokensWatched;
  const pools = status.poolsWatched;
  const watched = demo
    ? 'Watched: in demo mode, only the tokens of the recorded data.'
    : tokens && pools
      ? `Watched all the time: ${formatCount(tokens)} ${plural(tokens, 'token')}, checked for moves every ${every}, and the trades of ${formatCount(pools)} ${plural(pools, 'pool')}, kept for the news.`
      : `Watched all the time: the tokens that move, checked every ${every}, and the trades of their top pools, kept for the news.`;
  return {
    watched,
    onDemand:
      'On demand: any other Solana token with a CoinGecko pool. Ask below and the agent reads it now.',
  };
}
