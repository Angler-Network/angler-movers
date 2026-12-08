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

export interface FollowResult {
  wallet: string;
  followed: FollowedToken[];
  uncovered: string[];
  /** Held mints beyond `WALLET_MAX_MINTS`: not looked up, so neither followed nor listed. */
  skipped: number;
}

export interface FollowDeps {
  reader?: WalletReader;
  coingecko?: CoingeckoSource;
  now?: Date;
}

/**
 * Follows the Coingecko coins a wallet holds: reads its token accounts, drops empty balances,
 * resolves mints to coins, drops stablecoins, and stores the rest for the detector. Following a
 * wallet again replaces what was stored for it. The store is written only after every step worked.
 * The CLI and the web view both call this function.
 */
export async function followWallet(
  config: Config,
  address: string,
  {
    reader = createWalletReader(config),
    coingecko = coingeckoSource(config),
    now = new Date(),
  }: FollowDeps = {},
): Promise<FollowResult> {
  const wallet = base58Address.safeParse(address.trim());
  if (!wallet.success) throw new InvalidWalletError('Not a Solana wallet address');

  const { accounts } = await reader.tokenAccounts(wallet.data);
  const mints = [...balancesByMint(accounts).keys()];
  const looked = mints.slice(0, config.wallet.maxMints);
  const { followed, uncovered } = await resolveMints(
    coingecko,
    looked,
    config.detector.lookupConcurrency,
  );
  await saveWalletFollow(
    `${config.dataDir}/${config.wallet.followedFile}`,
    wallet.data,
    followed,
    now,
  );
  return { wallet: wallet.data, followed, uncovered, skipped: mints.length - looked.length };
}
