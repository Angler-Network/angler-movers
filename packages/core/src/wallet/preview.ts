import type { Config } from '../config.ts';
import { createTtlCache } from '../sources/coingecko/cache.ts';
import { coingeckoSource } from '../sources/coingecko/index.ts';
import { MS_PER_SEC } from '../time.ts';
import { type FollowDeps, previewWallet, type WalletPreview } from './follow.ts';

/**
 * The preview for a page any visitor can open: a lower mint limit, and one answer per address for
 * the CoinGecko cache time, shared by visitors who ask at once. A failure is not kept. Keep one
 * instance per process.
 */
export function createWalletPreview(config: Config, deps: FollowDeps = {}) {
  const cache = createTtlCache<Promise<WalletPreview>>(config.coingecko.cacheTtlSec * MS_PER_SEC);
  const coingecko = deps.coingecko ?? coingeckoSource(config);
  return (address: string): Promise<WalletPreview> => {
    const key = address.trim();
    const kept = cache.get(key);
    if (kept) return kept;
    const preview = previewWallet(config, key, {
      maxMints: config.wallet.previewMaxMints,
      ...deps,
      coingecko,
    });
    cache.set(key, preview);
    preview.catch(() => cache.delete(key));
    return preview;
  };
}
