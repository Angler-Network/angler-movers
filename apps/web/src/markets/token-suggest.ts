import type { Config } from '@angler-movers/core';
import { coingeckoSource } from '../core.ts';
import { SUGGEST_MIN_CHARS, type Suggestion } from './suggestion.ts';
import { knownTokens } from './tokens.ts';

/**
 * Tokens that start with the text: first the ones the agent holds a note about (no call is made),
 * then the coins CoinGecko search returns, as many as the config allows. A search that fails leaves
 * only the first kind: suggestions are a help, never an error.
 */
export async function suggest(config: Config, text: string): Promise<Suggestion[]> {
  const needle = text.trim().toLowerCase();
  if (needle.length < SUGGEST_MIN_CHARS) return [];
  const { max } = config.webTokenSearch;
  const starts = (value: string | undefined) => value?.toLowerCase().startsWith(needle) ?? false;
  const noted: Suggestion[] = (await knownTokens(config))
    .filter((token) => starts(token.symbol) || starts(token.name))
    .map(({ mint, symbol, name }) => ({ symbol, name, href: `/token/${mint}` }));
  const listed = new Set(noted.map((item) => item.symbol.toLowerCase()));
  let searched: Suggestion[] = [];
  if (noted.length < max) {
    try {
      const { coins } = (await coingeckoSource(config).search(needle)).data;
      searched = coins
        .filter((coin) => !listed.has(coin.symbol.toLowerCase()))
        .map((coin) => ({
          symbol: coin.symbol.toUpperCase(),
          name: coin.name,
          rank: coin.market_cap_rank,
          image: coin.thumb,
          href: `/token?q=${encodeURIComponent(coin.symbol)}`,
        }));
    } catch {
      // Without CoinGecko (no key, demo mode without a recording) the notes still answer.
    }
  }
  return [...noted, ...searched].slice(0, max);
}
