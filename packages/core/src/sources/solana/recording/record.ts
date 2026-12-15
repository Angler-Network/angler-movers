import type { Rpc } from '../rpc.ts';
import { mintAccountResultSchema, mintSchema, type RawMint } from '../schema.ts';

/**
 * Fetches everything one mint needs. Live mode calls it per request; the fixture recorder calls it
 * once per demo token and writes the result to `fixtures/solana/<mint>.json`.
 */
export async function recordMint(rpc: Rpc, mint: string, now: Date = new Date()): Promise<RawMint> {
  mintSchema.parse(mint);
  const account = await rpc(
    'getAccountInfo',
    [mint, { encoding: 'jsonParsed' }],
    mintAccountResultSchema,
  );
  if (account.value === null) throw new Error(`${mint} is not a mint account`);
  return { fetchedAt: now.toISOString(), account };
}
