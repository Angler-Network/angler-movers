import type { Rpc } from '../sources/solana/index.ts';
import { base58Address } from '../util/address.ts';
import { type TokenAccount, tokenAccountsResultSchema, type WalletAccounts } from './schema.ts';

/**
 * Reads the token accounts of one wallet from each token program, one call after the other
 * (a public RPC node limits parallel calls). The live reader calls it per request; the fixture
 * recorder calls it once and writes the result to `fixtures/solana/wallets/<owner>.json`.
 */
export async function recordWalletAccounts(
  rpc: Rpc,
  owner: string,
  programIds: readonly string[],
  now: Date = new Date(),
): Promise<WalletAccounts> {
  base58Address.parse(owner);
  const accounts: TokenAccount[] = [];
  for (const programId of programIds) {
    const result = await rpc(
      'getTokenAccountsByOwner',
      [owner, { programId }, { encoding: 'jsonParsed' }],
      tokenAccountsResultSchema,
    );
    for (const { account } of result.value) {
      const { mint, tokenAmount } = account.data.parsed.info;
      accounts.push({ mint, amount: tokenAmount.amount, decimals: tokenAmount.decimals });
    }
  }
  return { fetchedAt: now.toISOString(), accounts };
}

export interface Holding {
  /** Base units, summed over the accounts of the mint. */
  amount: bigint;
  decimals: number;
}

/** Holding of each mint across all accounts and both programs. Empty accounts are left out. */
export function balancesByMint(accounts: readonly TokenAccount[]): Map<string, Holding> {
  const balances = new Map<string, Holding>();
  for (const { mint, amount, decimals } of accounts) {
    const value = BigInt(amount);
    if (value === 0n) continue;
    balances.set(mint, { amount: (balances.get(mint)?.amount ?? 0n) + value, decimals });
  }
  return balances;
}
