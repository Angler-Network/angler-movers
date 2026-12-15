import type { Source } from '../../data-model.ts';
import { NEWS_ENDPOINT } from '../../sources/angler/index.ts';

/** The CoinGecko page and route a response came from; `url` names the page of a pool or a token instead. */
export const sourceOf = (
  { endpoint, pageUrl }: { endpoint: string; pageUrl: string },
  at: string,
  url = pageUrl,
): Source => ({ provider: 'coingecko', url, endpoint, fetchedAt: at });

/** A news item, or the request that was made to find none. `publishedAt` is set for an article; `endpoint` for a request. */
export const anglerSource = (
  url: string,
  at: string,
  { publishedAt, endpoint = NEWS_ENDPOINT }: { publishedAt?: string; endpoint?: string } = {},
): Source => ({
  provider: 'angler',
  url,
  endpoint,
  fetchedAt: at,
  ...(publishedAt && { publishedAt }),
});

/** A wallet or a transaction: the explorer is where a reader checks it onchain. */
export const explorerSource = (url: string, page: 'account' | 'tx', at: string): Source => ({
  provider: 'solana',
  url,
  endpoint: `solana:explorer/${page}`,
  fetchedAt: at,
});
