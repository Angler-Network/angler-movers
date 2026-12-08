import type { Config } from '../../config.ts';
import { fixturesRoot } from '../../fixtures.ts';
import { createFixtureChainSource } from './fixtures.ts';
import { createLiveChainSource } from './live.ts';
import type { ChainSource } from './schema.ts';

export { buildFacts, sharePct } from './facts.ts';
export { recordMint, TOP_HOLDERS } from './record.ts';
export { createRpc, type Rpc, RpcError, RpcUnavailableError } from './rpc.ts';
export type { ChainSource, Fact, Holder, Holders, RawMint, TokenFacts } from './schema.ts';

export function createChainSource(config: Config): ChainSource {
  const { rpcUrl, explorerUrl, explorerTokenPath } = config.solana;
  const explorer = { url: explorerUrl, tokenPath: explorerTokenPath };
  return config.demoMode
    ? createFixtureChainSource(explorer, fixturesRoot(config))
    : createLiveChainSource({ rpcUrl, explorer, timeoutMs: config.httpTimeoutMs });
}
