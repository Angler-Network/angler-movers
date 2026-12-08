import { readFixture } from '../../fixtures.ts';
import { buildFacts, type ExplorerLinks } from './facts.ts';
import { type ChainSource, mintSchema, rawMintSchema, type TokenFacts } from './schema.ts';

/** Replays `solana/<mint>.json` as recorded by `recordMint`, whatever the time: demo mode replays one fixed day. */
export function createFixtureChainSource(explorer: ExplorerLinks, root: string): ChainSource {
  return {
    async tokenFacts(mint: string): Promise<TokenFacts> {
      mintSchema.parse(mint);
      const raw = await readFixture(root, `solana/${mint}.json`, rawMintSchema);
      return buildFacts(mint, raw, explorer);
    },
  };
}
