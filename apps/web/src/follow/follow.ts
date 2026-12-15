import type { Config, WalletPreview } from '@angler-movers/core';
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
} from '../core.ts';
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

/**
 * The words of a finished preview. A preview that did not look up every held mint never says
 * 'Would follow N': the coins it found are the first ones it read, not the list `movers follow` makes.
 */
export function previewState(result: WalletPreview): Extract<PreviewState, { status: 'done' }> {
  const tokens = result.followed.map(({ symbol, name, mint }) => ({ symbol, name, mint }));
  const uncovered = result.uncovered.length;
  const notLooked = result.skipped + result.rateLimited + result.unreadable;
  const found = tokens.length;
  const complete = notLooked === 0;
  const symbols = tokens.map((t) => t.symbol).join(', ');
  const reasons = [
    [result.skipped, "beyond the web preview's limit"],
    [result.rateLimited, 'because CoinGecko limited the calls'],
    [result.unreadable, 'with an answer that could not be read'],
  ]
    .filter(([count]) => count !== 0)
    .map(([count, why]) => `${count} ${why}`);
  const headline = !complete
    ? `Looked up ${result.held - notLooked} of ${result.held} ${plural(result.held, 'token')}: ${found} CoinGecko ${plural(found, 'coin')} found so far. movers follow reads the whole wallet.`
    : found === 0
      ? nothingToFollowLine(result.held)
      : `Would follow ${found} ${plural(found, 'token')}: ${symbols}.`;
  return {
    status: 'done',
    tokens,
    uncovered,
    notLooked,
    headline,
    uncoveredText:
      uncovered > 0
        ? `${uncovered} held ${plural(uncovered, 'token is', 'tokens are')} not a CoinGecko coin and ${plural(uncovered, 'is', 'are')} not followed. Stablecoins are left out.`
        : undefined,
    notLookedText: complete
      ? undefined
      : `${found > 0 ? `Found so far: ${symbols}. ` : ''}${notLooked} held ${plural(notLooked, 'token was', 'tokens were')} not looked up: ${reasons.join(', ')}.`,
  };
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
    return previewState(await preview(address));
  } catch (error) {
    return previewFailure(error, config.wallet.web.maxAccounts);
  }
}
