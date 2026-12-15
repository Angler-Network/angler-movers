import { z } from 'zod';
import type { Rpc } from '../rpc.ts';
import { type HolderAccount, mintSchema } from '../schema.ts';
import { type ExplorerLinks, explorerPageUrl } from './facts.ts';

/** The program that owns every plain account: a wallet that holds SOL, and nothing else. */
export const SYSTEM_PROGRAM = '11111111111111111111111111111111';

/** `getMultipleAccounts` takes at most this many addresses in one call. */
const MAX_ADDRESSES = 100;

/**
 * Result of `getMultipleAccounts` with no data (`dataSlice` of length 0): the owner program of each
 * address, in the order asked, and `null` for an address that holds no account.
 */
const accountsResultSchema = z.object({
  value: z.array(z.object({ owner: z.string() }).nullable()),
});

/** What the recorder stores and the fixture source replays: the owner program of each address, or `null` for none. */
export const rawAccountsSchema = z.object({
  fetchedAt: z.iso.datetime(),
  mint: mintSchema,
  accounts: z.array(z.object({ address: z.string(), owner: z.string().nullable() })),
});
export type RawAccounts = z.infer<typeof rawAccountsSchema>;

/** Where the accounts of the top holders of a mint live, relative to the fixtures root. */
export const holderAccountsFixturePath = (mint: string): string => `solana/holders/${mint}.json`;

/** Each account read, linked to its explorer page, where a reader sees the owner program. */
export function holderAccountsOf(raw: RawAccounts, explorer: ExplorerLinks): HolderAccount[] {
  return raw.accounts.map(({ address, owner }) => ({
    address,
    owner,
    source: {
      provider: 'solana',
      url: explorerPageUrl(explorer.url, explorer.accountPath, address),
      endpoint: 'solana:getMultipleAccounts',
      fetchedAt: raw.fetchedAt,
    },
  }));
}

/** One `getMultipleAccounts` call for the holder addresses of a mint: who owns each account, if one exists. */
export async function recordAccounts(
  rpc: Rpc,
  mint: string,
  addresses: readonly string[],
  now: Date = new Date(),
): Promise<RawAccounts> {
  mintSchema.parse(mint);
  const asked = addresses.slice(0, MAX_ADDRESSES);
  const result = await rpc(
    'getMultipleAccounts',
    [asked, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } }],
    accountsResultSchema,
  );
  if (result.value.length !== asked.length) {
    throw new Error('getMultipleAccounts: the node answered for another number of addresses');
  }
  return {
    fetchedAt: now.toISOString(),
    mint,
    accounts: asked.map((address, index) => ({
      address,
      owner: result.value[index]?.owner ?? null,
    })),
  };
}
