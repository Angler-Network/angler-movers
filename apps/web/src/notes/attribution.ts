import type { Config } from '@angler-movers/core';
import type { Attribution } from '@/components/note/attribution-line.tsx';
import { ATTRIBUTION_TEXT } from '../core.ts';

/** The CoinGecko line a block of CoinGecko data carries next to it. */
export const coingeckoAttribution = (config: Config): Attribution => ({
  text: ATTRIBUTION_TEXT,
  url: config.attribution.coingeckoUrl,
});
