import { holderAccountsOf, recordAccounts } from './accounts.ts';
import { buildFacts, type ExplorerLinks } from './facts.ts';
import { recordMint } from './record.ts';
import { createRpc } from './rpc.ts';
import type { ChainSource, TokenFacts } from './schema.ts';

export type LiveOptions = {
  rpcUrl: string;
  explorer: ExplorerLinks;
  timeoutMs: number;
  retryDelayMs: number;
};

export function createLiveChainSource({
  rpcUrl,
  explorer,
  timeoutMs,
  retryDelayMs,
}: LiveOptions): ChainSource {
  const rpc = createRpc(rpcUrl, timeoutMs, undefined, retryDelayMs);
  return {
    async tokenFacts(mint: string): Promise<TokenFacts> {
      return buildFacts(mint, await recordMint(rpc, mint), explorer);
    },
    async holderAccounts(mint, addresses) {
      return holderAccountsOf(await recordAccounts(rpc, mint, addresses), explorer);
    },
  };
}
