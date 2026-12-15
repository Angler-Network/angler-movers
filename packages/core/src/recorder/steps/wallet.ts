import { z } from 'zod';
import type { Config } from '../../config/config.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import type { Rpc } from '../../sources/solana/index.ts';
import { base58Address } from '../../util/address.ts';
import { errorName } from '../../util/error-name.ts';
import { balancesByMint, recordWalletAccounts } from '../../wallet/index.ts';

/** `getTransaction` with `jsonParsed`: the first account key pays the fee, so it is the swapper. */
const transactionResultSchema = z
  .object({
    transaction: z.object({
      message: z.object({
        accountKeys: z.array(z.object({ pubkey: base58Address })).min(1),
      }),
    }),
  })
  .nullable();

export interface RecordedWallet {
  owner: string;
  /** Relative to the fixtures root. */
  path: string;
  json: Awaited<ReturnType<typeof recordWalletAccounts>>;
}

/**
 * Finds a real wallet that holds one of the recorded tokens, so no wallet address is picked by hand:
 * the fee payer of a recent swap in the token's main pool. A wallet with more token accounts than
 * `WALLET_MAX_MINTS` is a bot or an exchange: it is skipped. Returns undefined when no trade leads
 * to a fitting wallet.
 */
export async function recordWallet(
  config: Config,
  recorded: CoingeckoSource,
  rpc: Rpc,
  mints: readonly string[],
  now: Date,
  warn: (message: string) => void,
): Promise<RecordedWallet | undefined> {
  for (const mint of mints) {
    const [pool] = (await recorded.tokenPools(mint)).data.data;
    if (!pool) continue;
    const trades = (await recorded.trades(pool.attributes.address)).data.data;
    for (const trade of trades.slice(0, config.recorder.walletTradesTried)) {
      try {
        const owner = await feePayer(rpc, trade.attributes.tx_hash);
        if (!owner) continue;
        const json = await recordWalletAccounts(rpc, owner, config.solana.tokenProgramIds, now);
        const held = balancesByMint(json.accounts);
        if (json.accounts.length <= config.wallet.maxMints && mints.some((m) => held.has(m))) {
          return { owner, path: `solana/wallets/${owner}.json`, json };
        }
      } catch (error) {
        // A public node refuses or limits some calls: that swap is skipped, the next one is tried.
        warn(`wallet: a swap was skipped (${errorName(error)})`);
      }
    }
  }
  return undefined;
}

async function feePayer(rpc: Rpc, signature: string): Promise<string | undefined> {
  const result = await rpc(
    'getTransaction',
    [signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
    transactionResultSchema,
  );
  return result?.transaction.message.accountKeys[0]?.pubkey;
}
