import type { Config } from '@angler-movers/core';
import { FixtureError, FollowStoreError, followWallet, InvalidWalletError } from './core.ts';
import type { FollowState } from './follow-state.ts';

const MESSAGES = {
  invalid: 'That is not a Solana wallet address.',
  demo: 'Demo mode can follow only a recorded wallet.',
  store: 'The saved list of followed wallets cannot be read. Check the data directory.',
  failed: 'The wallet could not be read. Try again later.',
} as const;

/** One message for each failure, never the error text: it may name a provider URL. */
function failure(error: unknown): FollowState {
  const message =
    error instanceof InvalidWalletError
      ? MESSAGES.invalid
      : error instanceof FixtureError
        ? MESSAGES.demo
        : error instanceof FollowStoreError
          ? MESSAGES.store
          : MESSAGES.failed;
  if (message === MESSAGES.failed) {
    console.error(`follow wallet failed: ${error instanceof Error ? error.name : 'Error'}`);
  }
  return { status: 'error', message };
}

/** The same core function as `movers follow`, with its result shaped for the page. */
export async function runFollow(config: Config, address: string): Promise<FollowState> {
  try {
    const result = await followWallet(config, address);
    return {
      status: 'done',
      followed: result.followed.map(({ symbol, name }) => ({ symbol, name })),
      uncovered: result.uncovered.length,
      skipped: result.skipped,
    };
  } catch (error) {
    return failure(error);
  }
}
