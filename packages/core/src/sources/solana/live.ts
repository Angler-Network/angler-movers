import { buildFacts, type ExplorerLinks } from './facts.ts';
import { recordMint } from './record.ts';
import { createRpc } from './rpc.ts';
import type { ChainSource, TokenFacts } from './schema.ts';

export type LiveOptions = { rpcUrl: string; explorer: ExplorerLinks; timeoutMs: number };

export function createLiveChainSource({ rpcUrl, explorer, timeoutMs }: LiveOptions): ChainSource {
  const rpc = createRpc(rpcUrl, timeoutMs);
  return {
    async tokenFacts(mint: string): Promise<TokenFacts> {
      return buildFacts(mint, await recordMint(rpc, mint), explorer);
    },
  };
}
