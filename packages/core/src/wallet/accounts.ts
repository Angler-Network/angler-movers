import { base58Address } from '../address.ts';
import type { Rpc } from '../sources/solana/index.ts';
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
      accounts.push({ mint, amount: tokenAmount.amount });
    }
  }
  return { fetchedAt: now.toISOString(), accounts };
}

/** Balance of each mint across all accounts and both programs, in base units. Empty accounts are left out. */
export function balancesByMint(accounts: readonly TokenAccount[]): Map<string, bigint> {
  const balances = new Map<string, bigint>();
  for (const { mint, amount } of accounts) {
    const value = BigInt(amount);
    if (value === 0n) continue;
    balances.set(mint, (balances.get(mint) ?? 0n) + value);
  }
  return balances;
}
