import type { Config } from '../config/config.ts';
import { createRpc } from '../sources/solana/index.ts';
import { base58Address } from '../util/address.ts';
import { fixturesRoot, listFixtureIds, readFixture } from '../util/files/fixtures.ts';
import { recordWalletAccounts } from './accounts.ts';
import { type WalletReader, walletAccountsSchema } from './schema.ts';

/**
 * Bytes one token account takes in the `jsonParsed` answer: 526 to 586 measured on a mainnet node,
 * with room for a Token-2022 account that carries extensions.
 */
const ACCOUNT_BYTES = 1000;

/**
 * Demo mode replays `solana/wallets/<owner>.json`, so only a recorded wallet can be followed there.
 * With `maxAccounts` the live read stops at the size of that many accounts (`ResponseTooLargeError`),
 * so a wallet with far more accounts is never held in memory.
 */
export function createWalletReader(config: Config, maxAccounts?: number): WalletReader {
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
  const rpc = createRpc(
    rpcUrl,
    config.httpTimeoutMs,
    maxAccounts === undefined ? undefined : maxAccounts * ACCOUNT_BYTES,
    config.solana.rpcRetryMs,
  );
  return { tokenAccounts: (owner) => recordWalletAccounts(rpc, owner, tokenProgramIds) };
}

/** The wallets demo mode can follow: the ones with a recording. */
export function demoWallets(config: Config): Promise<string[]> {
  return listFixtureIds(fixturesRoot(config), 'solana/wallets');
}
