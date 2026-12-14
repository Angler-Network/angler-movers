import type { Config } from '../../config.ts';
import { fixturesRoot } from '../../fixtures.ts';
import { createFixtureChainSource } from './fixtures.ts';
import { createLiveChainSource } from './live.ts';
import { createRpc } from './rpc.ts';
import type { ChainSource } from './schema.ts';
import type { TransferSource } from './transfer.ts';
import { createFixtureTransferSource, createLiveTransferSource } from './transfer-source.ts';
import { checkTransaction, type TxCheck } from './tx-check.ts';

export {
  holderAccountsFixturePath,
  type RawAccounts,
  recordAccounts,
  SYSTEM_PROGRAM,
} from './accounts.ts';
export { isOnCurve } from './curve.ts';
export { buildFacts, explorerPageUrl } from './facts.ts';
export { receiverFailure } from './failure.ts';
export { chainFixturePath } from './fixtures.ts';
export {
  createMemoSender,
  type MemoKey,
  type MemoOnChain,
  type MemoSender,
  type MemoSent,
  MemoUnconfirmedError,
  parseSecretKey,
  readMemo,
  signMemoTransaction,
} from './memo.ts';
export { recordMint } from './record.ts';
export { createRpc, type Rpc, RpcError, RpcUnavailableError } from './rpc.ts';
export type { ChainSource, Fact, HolderAccount, RawMint, TokenFacts } from './schema.ts';
export {
  type RawTransfer,
  type Receiver,
  receiverOf,
  recordTransfer,
  type TransferSource,
  transferFixturePath,
} from './transfer.ts';
export { checkTransaction, type TxCheck } from './tx-check.ts';

export function createChainSource(config: Config): ChainSource {
  const { rpcUrl, explorerUrl, explorerTokenPath, explorerAccountPath } = config.solana;
  const explorer = {
    url: explorerUrl,
    tokenPath: explorerTokenPath,
    accountPath: explorerAccountPath,
  };
  return config.demoMode
    ? createFixtureChainSource(explorer, fixturesRoot(config))
    : createLiveChainSource({
        rpcUrl,
        explorer,
        timeoutMs: config.httpTimeoutMs,
        retryDelayMs: config.solana.rpcRetryMs,
      });
}

/** Who received a token in a transaction: Solana RPC live, the recorded transactions in demo mode. */
export function createTransferSource(config: Config): TransferSource {
  return config.demoMode
    ? createFixtureTransferSource(fixturesRoot(config))
    : createLiveTransferSource(
        config.solana.rpcUrl,
        config.httpTimeoutMs,
        config.solana.rpcRetryMs,
      );
}

/**
 * Reads a transaction on Solana RPC: its block time and whether it succeeded. Demo mode reads no
 * node, so every check fails and a view shows the link match only.
 */
export function createTxChecker(config: Config): (signature: string) => Promise<TxCheck> {
  if (config.demoMode) {
    return () => Promise.reject(new Error('Demo mode reads no Solana node'));
  }
  const rpc = createRpc(
    config.solana.rpcUrl,
    config.httpTimeoutMs,
    undefined,
    config.solana.rpcRetryMs,
  );
  return (signature) => checkTransaction(rpc, signature);
}
