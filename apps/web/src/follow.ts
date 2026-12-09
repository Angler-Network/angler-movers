import type { Config } from '@angler-movers/core';
import {
  createWalletPreview,
  errorName,
  FixtureError,
  failureLine,
  InvalidWalletError,
  nothingToFollowLine,
  PreviewBusyError,
  plural,
  WalletTooLargeError,
} from './core.ts';
import type { PreviewState } from './follow-state.ts';

const MESSAGES = {
  empty: 'Paste a Solana wallet address first.',
  invalid: 'That is not a Solana wallet address.',
  demo: 'Demo mode can preview only a recorded wallet.',
  failed: 'The wallet could not be read. Try again later.',
} as const;

/** One message for each failure, never the raw error text: it may name a provider URL. A failed service call names the service, as `movers follow` does, without the setting to check. */
export function previewFailure(error: unknown, accountLimit: number): PreviewState {
  if (error instanceof InvalidWalletError) return { status: 'error', message: MESSAGES.invalid };
  if (error instanceof FixtureError) return { status: 'error', message: MESSAGES.demo };
  if (error instanceof PreviewBusyError) {
    return {
      status: 'error',
      message: `The preview is busy. Try again in ${error.retryInSec} s.`,
    };
  }
  if (error instanceof WalletTooLargeError) {
    return {
      status: 'error',
      message: `This wallet has more than ${accountLimit} token accounts, more than the web preview reads. Run movers follow <address> to read it.`,
    };
  }
  console.error(`wallet preview failed: ${errorName(error)}`);
  return { status: 'error', message: failureLine(error, { fix: false }) ?? MESSAGES.failed };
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
          ? `${notLooked} more held ${plural(notLooked, 'token was', 'tokens were')} not looked up (the web preview looks up only the first tokens of a large wallet, or CoinGecko limited the calls, or its answer was unreadable). movers follow looks up more.`
          : undefined,
    };
  } catch (error) {
    return previewFailure(error, config.wallet.web.maxAccounts);
  }
}
