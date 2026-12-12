import { expect, it } from 'vitest';
import { receiverFailure } from './failure.ts';
import { RpcError, RpcUnavailableError } from './rpc.ts';

it.each([
  [new RpcUnavailableError('getTransaction: refused'), /Set a keyed SOLANA_RPC_URL/],
  [new RpcError('getTransaction: bad answer'), /did not answer the call.*RpcError/],
])('says in plain words why a receiver was not read: %s', (error, wanted) => {
  expect(receiverFailure(error)).toMatch(wanted);
  expect(receiverFailure(error)).not.toMatch(/^\w+Error/);
});
