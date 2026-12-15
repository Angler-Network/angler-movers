import type { Move } from '../../data-model.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import type { ChainSource } from '../../sources/solana/index.ts';
import { FixtureMissingError } from '../../util/files/fixtures.ts';
import { holderItems, TOP_HOLDERS } from '../items/holder-types.ts';
import { attempt, type Context } from './attempt.ts';
import type { EvidenceDraft } from './draft.ts';
import type { CoingeckoPart } from './fetch-coingecko.ts';

/**
 * One read of the accounts at the largest holder addresses, after the CoinGecko list, and the items
 * of the holder card. A failed read leaves each type unknown but the pools, and states no share
 * without them. A token recorded with no account file (demo mode) gives the same, with no warning.
 */
export async function collectHolderTypes(
  move: Move,
  chain: ChainSource,
  coingecko: Pick<CoingeckoSource, 'poolPageUrl'>,
  part: Pick<CoingeckoPart, 'holders' | 'pools'>,
  ctx: Context,
): Promise<EvidenceDraft[]> {
  const { holders, pools } = part;
  if (!holders) return [];
  const addresses = [...holders.data.data.attributes.holders]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, TOP_HOLDERS)
    .map((holder) => holder.address);
  if (addresses.length === 0) return [];
  const accounts = await attempt('solana', 'holder_accounts', ctx, () =>
    chain.holderAccounts(move.token.mint, addresses).catch((error: unknown) => {
      if (error instanceof FixtureMissingError) return undefined;
      throw error;
    }),
  );
  return holderItems(
    { holders, pools, poolPage: coingecko.poolPageUrl, accounts: accounts ?? [] },
    ctx.at,
  );
}
