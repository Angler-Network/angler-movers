import {
  ATTRIBUTION_TEXT,
  type Config,
  couldNotLookUpLine,
  demoWallets,
  FixtureError,
  followWallet,
  nothingToFollowLine,
  plural,
} from '@angler-movers/core';
import type { Out } from '../log.ts';

/** In demo mode only a recorded wallet can be read: name the ones that can. */
async function demoHint(config: Config): Promise<string> {
  const recorded = await demoWallets(config);
  return `Demo mode can follow only a recorded wallet: ${recorded.join(', ')}`;
}

export async function follow(config: Config, address: string, out: Out): Promise<void> {
  let result: Awaited<ReturnType<typeof followWallet>>;
  try {
    result = await followWallet(config, address);
  } catch (error) {
    if (config.demoMode && error instanceof FixtureError) throw new Error(await demoHint(config));
    throw error;
  }
  const { held, followed, kept, uncovered, skipped, rateLimited, unreadable, unchecked } = result;
  const following = [...followed, ...kept];
  const unread = following.length === 0 ? couldNotLookUpLine(result) : undefined;
  out(
    unread ??
      (following.length === 0
        ? nothingToFollowLine(held)
        : `Following ${following.length} ${plural(following.length, 'token')} of this wallet:`),
  );
  for (const token of following) out(`  ${token.symbol}  ${token.name}  ${token.mint}`);
  if (kept.length > 0) {
    out(
      `Kept ${kept.length} of them from the earlier run: this run could not look up ${unchecked.length} held ${plural(unchecked.length, 'mint')}, so it did not drop them. Run again later.`,
    );
  }
  if (uncovered.length > 0) {
    out(`Not followed: ${uncovered.length} held mints that are not a CoinGecko coin.`);
  }
  if (skipped > 0) {
    out(
      `Not looked up: ${skipped} held mints of lower value. Only the ${config.wallet.maxMints} most valuable are looked up (WALLET_MAX_MINTS): token amount times the CoinGecko price, or the token amount where CoinGecko has no price.`,
    );
  }
  if (rateLimited > 0 && !unread) {
    out(
      `Not looked up: ${rateLimited} held mints, because CoinGecko limited the calls (rate limited). Run again later.`,
    );
  }
  if (unreadable > 0 && !unread) {
    out(
      `Not looked up: ${unreadable} held mints, because CoinGecko sent an answer the agent could not read.`,
    );
  }
  out('Stablecoins and empty accounts are left out.');
  out(`${ATTRIBUTION_TEXT}: ${config.attribution.coingeckoUrl}`);
  if (config.demoMode) out('Demo mode: recorded wallet data.');
  if (unread) throw new Error('Nothing was followed: the lookups failed.');
}
