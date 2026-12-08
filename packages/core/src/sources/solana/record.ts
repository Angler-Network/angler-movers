import { type Rpc, RpcUnavailableError } from './rpc.ts';
import {
  largestResultSchema,
  mintAccountResultSchema,
  mintSchema,
  type RawMint,
} from './schema.ts';

/** Holders the facts report. The RPC returns up to 20 token accounts. */
export const TOP_HOLDERS = 10;

/**
 * Fetches and trims everything one mint needs. Live mode calls it per request; the fixture recorder
 * calls it once per demo token and writes the result to `fixtures/solana/<mint>.json`.
 * The calls run one after the other, which a public RPC needs. If the node refuses the holders call,
 * the recording keeps the reason; any other failure throws.
 */
export async function recordMint(rpc: Rpc, mint: string, now: Date = new Date()): Promise<RawMint> {
  mintSchema.parse(mint);
  const account = await rpc(
    'getAccountInfo',
    [mint, { encoding: 'jsonParsed' }],
    mintAccountResultSchema,
  );
  if (account.value === null) throw new Error(`${mint} is not a mint account`);
  const holders = await recordHolders(rpc, mint);
  return { fetchedAt: now.toISOString(), account, holders };
}

async function recordHolders(rpc: Rpc, mint: string): Promise<RawMint['holders']> {
  try {
    const largest = await rpc('getTokenLargestAccounts', [mint], largestResultSchema);
    return {
      status: 'ok',
      largest: { ...largest, value: largest.value.slice(0, TOP_HOLDERS) },
    };
  } catch (error) {
    if (error instanceof RpcUnavailableError) {
      return { status: 'unavailable', reason: error.message };
    }
    throw error;
  }
}
