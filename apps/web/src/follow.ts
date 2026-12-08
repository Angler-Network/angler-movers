import type { Config } from '@angler-movers/core';
import { createWalletPreview, FixtureError, InvalidWalletError } from './core.ts';
import type { PreviewState } from './follow-state.ts';

const MESSAGES = {
  invalid: 'That is not a Solana wallet address.',
  demo: 'Demo mode can preview only a recorded wallet.',
  failed: 'The wallet could not be read. Try again later.',
} as const;

/** One message for each failure, never the error text: it may name a provider URL. */
function failure(error: unknown): PreviewState {
  const message =
    error instanceof InvalidWalletError
      ? MESSAGES.invalid
      : error instanceof FixtureError
        ? MESSAGES.demo
        : MESSAGES.failed;
  if (message === MESSAGES.failed) {
    console.error(`wallet preview failed: ${error instanceof Error ? error.name : 'Error'}`);
  }
  return { status: 'error', message };
}

let preview: ReturnType<typeof createWalletPreview> | undefined;

/**
 * What `movers follow` would follow for this wallet. It stores nothing: the page is open to any
 * visitor, and the followed list drives the detector and the posts, so only the CLI writes it.
 */
export async function runPreview(config: Config, address: string): Promise<PreviewState> {
  try {
    preview ??= createWalletPreview(config);
    const result = await preview(address);
    return {
      status: 'done',
      tokens: result.followed.map(({ symbol, name }) => ({ symbol, name })),
      uncovered: result.uncovered.length,
      notLooked: result.skipped + result.rateLimited,
    };
  } catch (error) {
    return failure(error);
  }
}
