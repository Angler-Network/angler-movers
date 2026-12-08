import type { Config } from '@angler-movers/core';
import {
  createWalletPreview,
  errorName,
  FixtureError,
  failureLine,
  InvalidWalletError,
  nothingToFollowLine,
  plural,
} from './core.ts';
import type { PreviewState } from './follow-state.ts';

const MESSAGES = {
  empty: 'Paste a Solana wallet address first.',
  invalid: 'That is not a Solana wallet address.',
  demo: 'Demo mode can preview only a recorded wallet.',
  failed: 'The wallet could not be read. Try again later.',
} as const;

/** One message for each failure, never the raw error text: it may name a provider URL. A failed service call names the service and the setting to check. */
function failure(error: unknown): PreviewState {
  const message =
    error instanceof InvalidWalletError
      ? MESSAGES.invalid
      : error instanceof FixtureError
        ? MESSAGES.demo
        : (failureLine(error, { fix: false }) ?? MESSAGES.failed);
  if (message !== MESSAGES.invalid && message !== MESSAGES.demo) {
    console.error(`wallet preview failed: ${errorName(error)}`);
  }
  return { status: 'error', message };
}

let preview: ReturnType<typeof createWalletPreview> | undefined;

/**
 * What `movers follow` would follow for this wallet. It stores nothing: the page is open to any
 * visitor, and the followed list drives the detector and the posts, so only the CLI writes it.
 */
export async function runPreview(config: Config, address: string): Promise<PreviewState> {
  if (address.trim() === '') return { status: 'error', message: MESSAGES.empty };
  try {
    preview ??= createWalletPreview(config);
    const result = await preview(address);
    const tokens = result.followed.map(({ symbol, name }) => ({ symbol, name }));
    const uncovered = result.uncovered.length;
    const notLooked = result.skipped + result.rateLimited + result.unreadable;
    return {
      status: 'done',
      tokens,
      uncovered,
      notLooked,
      headline:
        tokens.length === 0
          ? nothingToFollowLine(result.held)
          : `Would follow ${tokens.length} ${plural(tokens.length, 'token')}: ${tokens.map((t) => t.symbol).join(', ')}.`,
      uncoveredText:
        uncovered > 0
          ? `${uncovered} held ${plural(uncovered, 'token is', 'tokens are')} not a CoinGecko coin and ${plural(uncovered, 'is', 'are')} not followed. Stablecoins are left out.`
          : undefined,
      notLookedText:
        notLooked > 0
          ? `${notLooked} more held ${plural(notLooked, 'token was', 'tokens were')} not looked up (the most valuable are looked up first; or a rate limit, or an unreadable answer).`
          : undefined,
    };
  } catch (error) {
    return failure(error);
  }
}
