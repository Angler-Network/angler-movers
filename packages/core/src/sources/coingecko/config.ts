import { z } from 'zod';
import { withoutTrailingSlash } from '../../util/net/url.ts';

/** Env variables of the CoinGecko reader and of the links to CoinGecko pages. */
export const coingeckoEnvShape = {
  COINGECKO_API_TIER: z.enum(['pro', 'demo']).default('pro'),
  COINGECKO_API_KEY: z.string().optional(),
  COINGECKO_PRO_BASE_URL: z.url().default('https://pro-api.coingecko.com/api/v3'),
  COINGECKO_DEMO_BASE_URL: z.url().default('https://api.coingecko.com/api/v3'),
  GECKOTERMINAL_SITE_URL: z.url().default('https://www.geckoterminal.com'),
  COINGECKO_MARKETS_CATEGORY: z.string().min(1).default('solana-ecosystem'),
  /** The coin of the chain itself (CoinGecko id) and the mint it trades under in the pools: SOL as wrapped SOL. */
  COINGECKO_NATIVE_COIN_ID: z.string().min(1).default('solana'),
  COINGECKO_NATIVE_MINT: z
    .string()
    .min(32)
    .max(44)
    .default('So11111111111111111111111111111111111111112'),
  COINGECKO_MARKETS_PER_PAGE: z.coerce.number().int().min(1).max(250).default(50),
  // The top-holders route returns 40 holders at most on Solana.
  COINGECKO_TOP_HOLDERS: z.coerce.number().int().min(1).max(40).default(10),
  // The simple token price route takes 30 addresses on the demo plan and 100 on a paid one.
  COINGECKO_PRICE_BATCH: z.coerce.number().int().min(1).max(100).default(30),
  // Pages of 300 trades that one range read follows at most: a busy pool beyond it is read partly, and says so.
  COINGECKO_TRADES_RANGE_MAX_PAGES: z.coerce.number().int().min(1).max(100).default(10),
  // CoinGecko terms forbid long storage: 300 s is the ceiling.
  COINGECKO_CACHE_TTL_SEC: z.coerce.number().int().min(0).max(300).default(120),
  COINGECKO_SITE_URL: z.url().default('https://www.coingecko.com'),
  // The reference page of a route that has no public page to show its figure, such as a wallet's profit and loss.
  COINGECKO_DOCS_URL: z.url().default('https://docs.coingecko.com/reference'),
  COINGECKO_ATTRIBUTION_URL: z.url().default('https://www.coingecko.com/en/api/'),
};

type CoingeckoEnv = z.infer<z.ZodObject<typeof coingeckoEnvShape>>;

export function buildCoingeckoConfig(env: CoingeckoEnv) {
  return {
    tier: env.COINGECKO_API_TIER,
    apiKey: env.COINGECKO_API_KEY,
    baseUrl:
      env.COINGECKO_API_TIER === 'pro' ? env.COINGECKO_PRO_BASE_URL : env.COINGECKO_DEMO_BASE_URL,
    keyHeader: env.COINGECKO_API_TIER === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key',
    siteUrl: env.COINGECKO_SITE_URL,
    terminalUrl: env.GECKOTERMINAL_SITE_URL,
    network: 'solana',
    nativeCoin: { id: env.COINGECKO_NATIVE_COIN_ID, mint: env.COINGECKO_NATIVE_MINT },
    vsCurrency: 'usd',
    priceChangeWindows: '1h,24h',
    marketsCategory: env.COINGECKO_MARKETS_CATEGORY,
    stablecoinCategory: 'stablecoins',
    /**
     * A coin page lists every category of the coin, and CoinGecko has about thirty that end in this
     * word ("Stablecoins", "Bridged Stablecoin", "EUR Stablecoin"). A coin of any of them is a stablecoin.
     */
    stablecoinCategorySuffix: 'stablecoin',
    marketsPerPage: env.COINGECKO_MARKETS_PER_PAGE,
    topHolders: env.COINGECKO_TOP_HOLDERS,
    docsUrl: withoutTrailingSlash(env.COINGECKO_DOCS_URL),
    priceBatch: env.COINGECKO_PRICE_BATCH,
    cacheTtlSec: env.COINGECKO_CACHE_TTL_SEC,
    /** The trades route returns 300 trades at most, from the last 24 hours. */
    tradesPageMax: 300,
    tradesLookbackSec: 86_400,
    /** The range route takes an absolute `from` and `to` and pages with a cursor, 300 trades a page at most. */
    tradesRangePerPage: 300,
    tradesRangeMaxPages: env.COINGECKO_TRADES_RANGE_MAX_PAGES,
  } as const;
}

/** Where CoinGecko data is credited wherever it is shown. */
export function buildAttributionConfig(env: CoingeckoEnv) {
  return { coingeckoUrl: env.COINGECKO_ATTRIBUTION_URL } as const;
}
