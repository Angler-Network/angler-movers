import type { Config } from '../config/config.ts';
import { formatAddress, plural } from '../note/render/format.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { walletAddress } from '../util/address.ts';
import { ResponseTooLargeError } from '../util/http.ts';
import { balancesByMint } from './accounts.ts';
import { planLookups } from './budget.ts';
import { orderByValue, rankByValue } from './rank.ts';
import { createWalletReader } from './reader.ts';
import { resolveMints } from './resolve.ts';
import type { FollowedToken, WalletReader } from './schema.ts';
import { saveWalletFollow } from './store.ts';

export class InvalidWalletError extends Error {
  override name = 'InvalidWalletError';
}

/** The wallet has more token accounts than the caller reads. The read stops, nothing is looked up. */
export class WalletTooLargeError extends Error {
  override name = 'WalletTooLargeError';
  readonly limit: number;
  constructor(limit: number) {
    super(`this wallet has more than ${limit} token accounts`);
    this.limit = limit;
  }
}

export function parseWallet(address: string): string {
  const wallet = walletAddress.safeParse(address.trim());
  if (!wallet.success) {
    throw new InvalidWalletError(`${formatAddress(address.trim())} is not a Solana wallet address`);
  }
  return wallet.data;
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
  /** The mints behind `rateLimited` and `unreadable`. */
  unchecked: string[];
}

/** What a follow stored: the preview, and the stored tokens of the wallet that this run could not check and kept. */
export interface FollowResult extends WalletPreview {
  kept: FollowedToken[];
}

/** Why a wallet gives nothing to follow: it holds no token, or none of its tokens is a coin to follow. */
export function nothingToFollowLine(held: number): string {
  return held === 0
    ? 'This wallet holds no tokens. Nothing to follow.'
    : `No CoinGecko coin to follow among the ${held} ${plural(held, 'token')} this wallet holds (stablecoins are left out). Nothing to follow.`;
}

/**
 * The lead line of a follow that followed nothing because lookups failed: the wallet may hold a
 * coin that was not looked up, so "no coin to follow" would state what the run did not establish.
 * Undefined when no lookup failed.
 */
export function couldNotLookUpLine({
  held,
  rateLimited,
  unreadable,
}: Pick<WalletPreview, 'held' | 'rateLimited' | 'unreadable'>): string | undefined {
  const failed = rateLimited + unreadable;
  if (failed === 0) return undefined;
  const reasons: [number, string][] = [
    [rateLimited, 'CoinGecko limited the calls'],
    [unreadable, 'CoinGecko sent an answer the agent could not read'],
  ];
  const given = reasons.filter(([count]) => count !== 0);
  const why =
    given.length === 1
      ? given[0]?.[1]
      : given.map(([count, reason]) => `${count} because ${reason}`).join(', ');
  const which =
    failed === held ? `the ${held} ${plural(held, 'token')}` : `${failed} of the ${held} tokens`;
  return `Could not look up ${which} this wallet holds: ${why}. Nothing was followed. Run again later.`;
}

export interface FollowDeps {
  reader?: WalletReader;
  coingecko?: CoingeckoSource;
  now?: Date;
  /** Most mints looked up. Default `WALLET_MAX_MINTS`. */
  maxMints?: number;
  /** Most CoinGecko calls, pricing and lookups together. Absent: no limit but `maxMints`. */
  maxLookups?: number;
  /** Most token accounts read. Absent: no limit. */
  maxAccounts?: number;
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
    maxLookups,
    maxAccounts,
  }: FollowDeps = {},
): Promise<WalletPreview> {
  const wallet = parseWallet(address);

  const { accounts } = await reader.tokenAccounts(wallet).catch((error: unknown) => {
    if (error instanceof ResponseTooLargeError && maxAccounts !== undefined) {
      throw new WalletTooLargeError(maxAccounts);
    }
    throw error;
  });
  if (maxAccounts !== undefined && accounts.length > maxAccounts) {
    throw new WalletTooLargeError(maxAccounts);
  }
  const holdings = balancesByMint(accounts);
  const { priceBatch } = config.coingecko;
  const { lookupConcurrency } = config.detector;
  const plan = planLookups(holdings.size, { maxMints, priceBatch, maxLookups });
  const mints = plan.price
    ? await rankByValue(coingecko, holdings, priceBatch, lookupConcurrency)
    : plan.count < holdings.size
      ? orderByValue(holdings, new Map())
      : [...holdings.keys()];
  const looked = mints.slice(0, plan.count);
  const { followed, uncovered, rateLimited, unreadable, unchecked } = await resolveMints(
    coingecko,
    config.coingecko.stablecoinCategorySuffix,
    looked,
    lookupConcurrency,
  );
  return {
    wallet,
    held: holdings.size,
    followed,
    uncovered,
    skipped: mints.length - looked.length,
    rateLimited,
    unreadable,
    unchecked,
  };
}

/**
 * Follows the CoinGecko coins a wallet holds: the preview, then the store, so the detector watches
 * them. Following a wallet again replaces what was stored for it, except the stored tokens whose
 * lookup was rate limited or unreadable in this run: they stay (`kept`), so a partial run never
 * shortens the list. The store is written only after every step worked. Only the CLI calls this;
 * the web view shows the preview.
 */
export async function followWallet(
  config: Config,
  address: string,
  deps: FollowDeps = {},
): Promise<FollowResult> {
  const preview = await previewWallet(config, address, deps);
  const store = await saveWalletFollow(
    `${config.dataDir}/${config.wallet.followedFile}`,
    preview.wallet,
    preview.followed,
    deps.now ?? new Date(),
    preview.unchecked,
  );
  const stored = store.wallets[preview.wallet]?.tokens ?? [];
  return { ...preview, kept: stored.slice(preview.followed.length) };
}
