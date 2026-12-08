import { base58Address } from '../address.ts';
import type { Config } from '../config.ts';
import { fixturesRoot, listFixtureIds, readFixture } from '../fixtures.ts';
import { createRpc } from '../sources/solana/index.ts';
import { recordWalletAccounts } from './accounts.ts';
import { type WalletReader, walletAccountsSchema } from './schema.ts';

/** Demo mode replays `solana/wallets/<owner>.json`, so only a recorded wallet can be followed there. */
export function createWalletReader(config: Config): WalletReader {
  const { rpcUrl, tokenProgramIds } = config.solana;
  if (config.demoMode) {
    const root = fixturesRoot(config);
    return {
      async tokenAccounts(owner) {
        base58Address.parse(owner);
        return readFixture(root, `solana/wallets/${owner}.json`, walletAccountsSchema);
      },
    };
  }
  const rpc = createRpc(rpcUrl, config.httpTimeoutMs);
  return { tokenAccounts: (owner) => recordWalletAccounts(rpc, owner, tokenProgramIds) };
}

/** The wallets demo mode can follow: the ones with a recording. */
export function demoWallets(config: Config): Promise<string[]> {
  return listFixtureIds(fixturesRoot(config), 'solana/wallets');
}
