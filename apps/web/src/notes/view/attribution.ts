import type { Config } from '@angler-movers/core';
import { ATTRIBUTION_TEXT } from '../../core.ts';

/** The CoinGecko line: its text and the page it links to. */
export type Attribution = { text: string; url: string };

/** The CoinGecko line a block of CoinGecko data carries next to it. */
export const coingeckoAttribution = (config: Config): Attribution => ({
  text: ATTRIBUTION_TEXT,
  url: config.attribution.coingeckoUrl,
});
