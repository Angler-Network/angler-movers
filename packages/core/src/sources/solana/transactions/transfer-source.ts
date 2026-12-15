import { readFixture } from '../../../util/files/fixtures.ts';
import { createRpc } from '../rpc.ts';
import {
  rawTransferSchema,
  recordTransfer,
  signatureSchema,
  type TransferSource,
  transferFixturePath,
} from './transfer.ts';

export function createLiveTransferSource(
  rpcUrl: string,
  timeoutMs: number,
  retryDelayMs: number,
): TransferSource {
  const rpc = createRpc(rpcUrl, timeoutMs, undefined, retryDelayMs);
  return { transfer: (txHash, mint) => recordTransfer(rpc, txHash, mint) };
}

/** Replays `solana/tx/<hash>.json`. A transaction that was not recorded throws, as an unreadable one does live. */
export function createFixtureTransferSource(root: string): TransferSource {
  return {
    async transfer(txHash, mint) {
      signatureSchema.parse(txHash);
      const raw = await readFixture(root, transferFixturePath(txHash), rawTransferSchema);
      if (raw.mint !== mint) throw new Error('The recorded transaction is about another mint');
      return raw;
    },
  };
}
