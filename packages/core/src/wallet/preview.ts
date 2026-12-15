import type { Config } from '../config/config.ts';
import { createTtlCache } from '../sources/coingecko/cache.ts';
import { coingeckoSource } from '../sources/coingecko/index.ts';
import { MS_PER_SEC } from '../util/time.ts';
import { type FollowDeps, parseWallet, previewWallet, type WalletPreview } from './follow.ts';
import { createPreviewGate } from './gate.ts';
import { createWalletReader } from './reader.ts';

/**
 * The preview for a page any visitor can open. It reads at most `wallet.web.maxAccounts` token
 * accounts and spends at most `wallet.web.maxLookups` CoinGecko calls. It runs one at a time, with a
 * pause after each (`PreviewBusyError` for a visitor who asks sooner). One answer per address is kept
 * for the CoinGecko cache time and shared by visitors who ask at once; it costs no call, so it is
 * never refused. A failure is not kept. Demo mode reads recordings and has no pause. Keep one
 * instance per process.
 */
export function createWalletPreview(config: Config, deps: FollowDeps = {}) {
  const { maxAccounts, maxLookups, cooldownSec } = config.wallet.web;
  const cache = createTtlCache<Promise<WalletPreview>>(config.coingecko.cacheTtlSec * MS_PER_SEC);
  const coingecko = deps.coingecko ?? coingeckoSource(config);
  const gate = createPreviewGate(config.demoMode ? 0 : cooldownSec);
  return (address: string): Promise<WalletPreview> => {
    const key = parseWallet(address);
    const kept = cache.get(key);
    if (kept) return kept;
    const leave = gate.enter();
    const preview = previewWallet(config, key, {
      reader: createWalletReader(config, maxAccounts),
      maxLookups,
      maxAccounts,
      ...deps,
      coingecko,
    }).finally(leave);
    cache.set(key, preview);
    preview.catch(() => cache.delete(key));
    return preview;
  };
}
