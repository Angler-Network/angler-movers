import type { Config } from '../../config/config.ts';
import { fixturesRoot } from '../../util/files/fixtures.ts';
import { createLiveChainSource } from './live.ts';
import { createFixtureChainSource } from './recording/fixtures.ts';
import { createRpc } from './rpc.ts';
import type { ChainSource } from './schema.ts';
import type { TransferSource } from './transactions/transfer.ts';
import {
  createFixtureTransferSource,
  createLiveTransferSource,
} from './transactions/transfer-source.ts';
import { checkTransaction, type TxCheck } from './transactions/tx-check.ts';

export { receiverFailure } from './failure.ts';
export { chainFixturePath } from './recording/fixtures.ts';
export { recordMint } from './recording/record.ts';
export { createRpc, type Rpc, RpcError, RpcUnavailableError } from './rpc.ts';
export type { ChainSource, Fact, HolderAccount, RawMint, TokenFacts } from './schema.ts';
export { holderAccountsFixturePath, recordAccounts, SYSTEM_PROGRAM } from './tokens/accounts.ts';
export { isOnCurve } from './tokens/curve.ts';
export { buildFacts, explorerPageUrl } from './tokens/facts.ts';
export {
  createMemoSender,
  type MemoSender,
  MemoUnconfirmedError,
  parseSecretKey,
  readMemo,
} from './transactions/memo.ts';
export {
  type RawTransfer,
  type Receiver,
  receiverOf,
  recordTransfer,
  type TransferSource,
  transferFixturePath,
} from './transactions/transfer.ts';
export type { TxCheck } from './transactions/tx-check.ts';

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
