import { type EvidenceDraft, entry } from '../collect/draft.ts';
import type { TopHoldersResponse } from './coingecko-types.ts';
import { sourceOf } from './source.ts';

/** CoinGecko sends the shares with four decimals; a sum of floats keeps no more than that. */
const PCT_DECIMALS = 4;

const HOLDERS_COUNT_LABEL = 'Number of holders the share covers';
const HOLDERS_SHARE_LABEL = 'Share of the supply held by the largest holders';

/**
 * The share CoinGecko lists for each holder, added up, and how many holders it covers: the route can
 * return fewer than asked. A token with no listed holder gives no item.
 */
export function topHolderItems(response: TopHoldersResponse, at: string): EvidenceDraft[] {
  const held = holderShare(response);
  if (!held) return [];
  const source = sourceOf(response, at);
  return [
    ...entry('holders', HOLDERS_COUNT_LABEL, held.count, 'count', source),
    ...entry('holders', HOLDERS_SHARE_LABEL, held.sharePct, 'pct', source),
  ];
}

/** The holders the list has and the share of the supply they own together; none for an empty list. */
export function holderShare(
  response: TopHoldersResponse,
): { count: number; sharePct: number } | undefined {
  const { holders } = response.data.data.attributes;
  if (holders.length === 0) return undefined;
  const share = holders.reduce((sum, holder) => sum + holder.percentage, 0);
  return { count: holders.length, sharePct: Number(share.toFixed(PCT_DECIMALS)) };
}
