import { walletAddress } from '../address.ts';
import type { Config } from '../config.ts';
import { formatAddress, plural } from '../note/format.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { balancesByMint } from './accounts.ts';
import { rankByValue } from './rank.ts';
import { createWalletReader } from './reader.ts';
import { resolveMints } from './resolve.ts';
import type { FollowedToken, WalletReader } from './schema.ts';
import { saveWalletFollow } from './store.ts';

export class InvalidWalletError extends Error {
  override name = 'InvalidWalletError';
}

export interface WalletPreview {
  wallet: string;
  /** Mints with a balance above zero, before the limit and before any lookup. */
  held: number;
  followed: FollowedToken[];
  uncovered: string[];
  /** Held mints beyond the limit: not looked up, so neither followed nor listed. */
  skipped: number;
  /** Mints CoinGecko refused to answer for (429): not looked up either. */
  rateLimited: number;
  /** Mints whose CoinGecko answer could not be read: not looked up either. */
  unreadable: number;
}

/** Why a wallet gives nothing to follow: it holds no token, or none of its tokens is a coin to follow. */
export function nothingToFollowLine(held: number): string {
  return held === 0
    ? 'This wallet holds no tokens. Nothing to follow.'
    : `No CoinGecko coin to follow among the ${held} ${plural(held, 'token')} this wallet holds (stablecoins are left out). Nothing to follow.`;
}

export interface FollowDeps {
  reader?: WalletReader;
  coingecko?: CoingeckoSource;
  now?: Date;
  /** Most mints looked up. Default `WALLET_MAX_MINTS`. */
  maxMints?: number;
}

/**
 * What following a wallet would do, without storing anything: reads its token accounts, drops empty
 * balances, keeps the `maxMints` most valuable (token amount times CoinGecko price, see `rankByValue`), resolves them to CoinGecko coins and
 * drops stablecoins.
 */
export async function previewWallet(
  config: Config,
  address: string,
  {
    reader = createWalletReader(config),
    coingecko = coingeckoSource(config),
    maxMints = config.wallet.maxMints,
  }: FollowDeps = {},
): Promise<WalletPreview> {
  const wallet = walletAddress.safeParse(address.trim());
  if (!wallet.success) {
    throw new InvalidWalletError(`${formatAddress(address.trim())} is not a Solana wallet address`);
  }

  const { accounts } = await reader.tokenAccounts(wallet.data);
  const holdings = balancesByMint(accounts);
  const mints =
    holdings.size <= maxMints
      ? [...holdings.keys()]
      : await rankByValue(
          coingecko,
          holdings,
          config.coingecko.priceBatch,
          config.detector.lookupConcurrency,
        );
  const looked = mints.slice(0, maxMints);
  const { followed, uncovered, rateLimited, unreadable } = await resolveMints(
    coingecko,
    config.coingecko.stablecoinCategorySuffix,
    looked,
    config.detector.lookupConcurrency,
  );
  return {
    wallet: wallet.data,
    held: holdings.size,
    followed,
    uncovered,
    skipped: mints.length - looked.length,
    rateLimited,
    unreadable,
  };
}

/**
 * Follows the CoinGecko coins a wallet holds: the preview, then the store, so the detector watches
 * them. Following a wallet again replaces what was stored for it. The store is written only after
 * every step worked. Only the CLI calls this; the web view shows the preview.
 */
export async function followWallet(
  config: Config,
  address: string,
  deps: FollowDeps = {},
): Promise<WalletPreview> {
  const preview = await previewWallet(config, address, deps);
  await saveWalletFollow(
    `${config.dataDir}/${config.wallet.followedFile}`,
    preview.wallet,
    preview.followed,
    deps.now ?? new Date(),
  );
  return preview;
}
