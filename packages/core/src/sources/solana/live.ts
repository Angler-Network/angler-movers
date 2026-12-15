import { recordMint } from './recording/record.ts';
import { createRpc } from './rpc.ts';
import type { ChainSource, TokenFacts } from './schema.ts';
import { holderAccountsOf, recordAccounts } from './tokens/accounts.ts';
import { buildFacts, type ExplorerLinks } from './tokens/facts.ts';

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
