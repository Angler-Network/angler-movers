import { errorName } from '../../util/error-name.ts';
import { RpcUnavailableError } from './rpc.ts';

/**
 * Why the receiver of a transaction was not read, in plain words and with the setting to change. The
 * error names the method only, never the URL, so it is safe to print.
 */
export function receiverFailure(error: unknown): string {
  return error instanceof RpcUnavailableError
    ? 'the Solana node refused or limited the call, so the receiver of some transactions is not read and those wallets are called signers. Set a keyed SOLANA_RPC_URL.'
    : `the Solana node did not answer the call, so the receiver of a transaction is not read (${errorName(error)}).`;
}
