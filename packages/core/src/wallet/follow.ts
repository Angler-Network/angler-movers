import { base58Address } from '../address.ts';
import type { Config } from '../config.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { balancesByMint } from './accounts.ts';
import { createWalletReader } from './reader.ts';
import { resolveMints } from './resolve.ts';
import type { FollowedToken, WalletReader } from './schema.ts';
import { saveWalletFollow } from './store.ts';

export class InvalidWalletError extends Error {
  override name = 'InvalidWalletError';
}

export interface WalletPreview {
  wallet: string;
  followed: FollowedToken[];
  uncovered: string[];
  /** Held mints beyond the limit: not looked up, so neither followed nor listed. */
  skipped: number;
  /** Mints Coingecko refused to answer for (429): not looked up either. */
  rateLimited: number;
  /** Mints whose CoinGecko answer could not be read: not looked up either. */
  unreadable: number;
}

export interface FollowDeps {
  reader?: WalletReader;
  coingecko?: CoingeckoSource;
  now?: Date;
  /** Most mints looked up. Default `WALLET_MAX_MINTS`. */
  maxMints?: number;
}

/** The mints a wallet holds, the largest base-unit amount first. Amounts of different decimals are not comparable, so this only keeps dust and spam from pushing out real holdings. */
function largestFirst(balances: ReadonlyMap<string, bigint>): string[] {
  return [...balances].sort(([, a], [, b]) => (a < b ? 1 : a > b ? -1 : 0)).map(([mint]) => mint);
}

/**
 * What following a wallet would do, without storing anything: reads its token accounts, drops empty
 * balances, keeps the largest `maxMints` by base-unit amount, resolves them to Coingecko coins and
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
  const wallet = base58Address.safeParse(address.trim());
  if (!wallet.success) throw new InvalidWalletError('Not a Solana wallet address');

  const { accounts } = await reader.tokenAccounts(wallet.data);
  const mints = largestFirst(balancesByMint(accounts));
  const looked = mints.slice(0, maxMints);
  const { followed, uncovered, rateLimited, unreadable } = await resolveMints(
    coingecko,
    config.coingecko.stablecoinCategoryName,
    looked,
    config.detector.lookupConcurrency,
  );
  return {
    wallet: wallet.data,
    followed,
    uncovered,
    skipped: mints.length - looked.length,
    rateLimited,
    unreadable,
  };
}

/**
 * Follows the Coingecko coins a wallet holds: the preview, then the store, so the detector watches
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
