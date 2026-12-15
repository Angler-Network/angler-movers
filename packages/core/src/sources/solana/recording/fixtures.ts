import { readFixture } from '../../../util/files/fixtures.ts';
import { type ChainSource, mintSchema, rawMintSchema, type TokenFacts } from '../schema.ts';
import {
  holderAccountsFixturePath,
  holderAccountsOf,
  rawAccountsSchema,
} from '../tokens/accounts.ts';
import { buildFacts, type ExplorerLinks } from '../tokens/facts.ts';

/** Where `recordMint` output lives, relative to the fixtures root. */
export const chainFixturePath = (mint: string): string => `solana/${mint}.json`;

/** Replays `solana/<mint>.json` as recorded by `recordMint`, whatever the time: demo mode replays one fixed day. */
export function createFixtureChainSource(explorer: ExplorerLinks, root: string): ChainSource {
  return {
    async tokenFacts(mint: string): Promise<TokenFacts> {
      mintSchema.parse(mint);
      const raw = await readFixture(root, chainFixturePath(mint), rawMintSchema);
      return buildFacts(mint, raw, explorer);
    },
    /** Replays `solana/holders/<mint>.json`; an address that was not recorded has no answer, so it stays unknown. */
    async holderAccounts(mint, addresses) {
      mintSchema.parse(mint);
      const raw = await readFixture(root, holderAccountsFixturePath(mint), rawAccountsSchema);
      const asked = new Set(addresses);
      return holderAccountsOf(
        { ...raw, accounts: raw.accounts.filter(({ address }) => asked.has(address)) },
        explorer,
      );
    },
  };
}
