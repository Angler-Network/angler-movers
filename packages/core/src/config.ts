import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { base58Address } from './address.ts';
import { ohlcvTimeframeSchema } from './sources/coingecko/schemas.ts';

/** A relative data dir is read from the repo root, so the CLI and the web app share one store. */
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

const flag = z
  .string()
  .transform((v) => v.toLowerCase())
  .pipe(z.enum(['true', 'false', '1', '0']))
  .transform((v) => v === 'true' || v === '1');

const optionalSecret = z.string().optional();

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** A token travels in this URL: https only, and plain http only to the local machine (tests). */
const secretUrl = z.url({ protocol: /^https?$/ }).refine((value) => {
  const url = new URL(value);
  return url.protocol === 'https:' || LOOPBACK_HOSTS.has(url.hostname);
}, 'must use https');

const envSchema = z
  .object({
    DEMO_MODE: flag.default(true),
    MOVERS_DATA_DIR: z.string().default('data'),
    MOVERS_FIXTURES_DIR: z.string().optional(),

    COINGECKO_API_TIER: z.enum(['pro', 'demo']).default('pro'),
    COINGECKO_API_KEY: optionalSecret,
    COINGECKO_PRO_BASE_URL: z.url().default('https://pro-api.coingecko.com/api/v3'),
    COINGECKO_DEMO_BASE_URL: z.url().default('https://api.coingecko.com/api/v3'),
    GECKOTERMINAL_SITE_URL: z.url().default('https://www.geckoterminal.com'),
    COINGECKO_MARKETS_CATEGORY: z.string().min(1).default('solana-ecosystem'),
    COINGECKO_MARKETS_PER_PAGE: z.coerce.number().int().min(1).max(250).default(50),
    // The top-holders route returns 40 holders at most on Solana.
    COINGECKO_TOP_HOLDERS: z.coerce.number().int().min(1).max(40).default(10),
    // Coingecko terms forbid long storage: 300 s is the ceiling.
    COINGECKO_CACHE_TTL_SEC: z.coerce.number().int().min(0).max(300).default(120),

    ANGLER_API_BASE_URL: z.url().default('https://api.angler.network'),
    ANGLER_API_KEY: optionalSecret,
    ANGLER_NEWS_LIMIT: z.coerce.number().int().min(1).max(200).default(20),

    EVIDENCE_NEWS_MAX_ITEMS: z.coerce.number().int().min(1).max(20).default(5),
    EVIDENCE_HEADLINE_MAX_CHARS: z.coerce.number().int().min(20).max(500).default(200),
    EVIDENCE_OHLCV_TIMEFRAME: ohlcvTimeframeSchema.default('hour'),
    EVIDENCE_OHLCV_AGGREGATE: z.coerce.number().int().min(1).max(60).default(1),

    SOLANA_RPC_URL: z.httpUrl().default('https://api.mainnet-beta.solana.com'),
    SOLANA_EXPLORER_URL: z.httpUrl().default('https://solscan.io'),
    SOLANA_EXPLORER_TOKEN_PATH: z.string().min(1).default('/token/'),
    SOLANA_EXPLORER_ACCOUNT_PATH: z.string().min(1).default('/account/'),
    SOLANA_EXPLORER_TX_PATH: z.string().min(1).default('/tx/'),
    SOLANA_TOKEN_PROGRAM_IDS: z
      .string()
      .default(
        'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA,TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
      )
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      )
      .pipe(z.array(base58Address).min(1)),
    WALLET_MAX_MINTS: z.coerce.number().int().min(1).max(1000).default(200),
    WALLET_PREVIEW_MAX_MINTS: z.coerce.number().int().min(1).max(1000).default(40),

    LLM_PROVIDER: z.enum(['openai', 'anthropic']).default('openai'),
    LLM_BASE_URL: z.url().optional(),
    LLM_API_KEY: optionalSecret,
    LLM_MODEL: z.string().optional(),
    LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
    LLM_MAX_TOKENS: z.coerce.number().int().positive().default(1024),

    COINGECKO_SITE_URL: z.url().default('https://www.coingecko.com'),
    COINGECKO_ATTRIBUTION_URL: z.url().default('https://www.coingecko.com/en/api/'),

    TELEGRAM_BOT_TOKEN: optionalSecret,
    TELEGRAM_CHAT_ID: z.string().optional(),
    TELEGRAM_API_BASE_URL: secretUrl.default('https://api.telegram.org'),
    DISCORD_WEBHOOK_URL: secretUrl.optional(),

    HTTP_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),

    MOVE_THRESHOLD_PCT: z.coerce.number().positive().default(15),
    WATCH_INTERVAL_SEC: z.coerce.number().int().positive().default(300),
    FOLLOWED_TOKENS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      )
      .pipe(z.array(base58Address)),
    MOVE_LOOKUP_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(4),

    GECKOTERMINAL_API_URL: z.url().default('https://api.geckoterminal.com/api/v2'),
    GECKOTERMINAL_API_VERSION: z
      .string()
      .regex(/^\d{8}$/)
      .default('20230302'),
    RECORDER_NEWS_LOOKBACK_HOURS: z.coerce.number().int().min(1).max(720).default(72),
    RECORDER_NEWS_LOOKBACK_STEPS: z.coerce.number().int().min(1).max(10).default(3),
    RECORDER_MAX_MOVES: z.coerce.number().int().min(1).max(100).default(12),
    RECORDER_WALLET_TRADES_TRIED: z.coerce.number().int().min(1).max(50).default(5),
    RECORDER_TOKEN_COUNT: z.coerce.number().int().min(1).max(10).default(3),
    RECORDER_REQUEST_DELAY_MS: z.coerce.number().int().min(0).default(4_000),
    RECORDER_RETRY_WAIT_MS: z.coerce.number().int().min(0).default(30_000),
    RECORDER_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
    RECORDER_MAX_POOLS: z.coerce.number().int().min(1).max(20).default(3),
    RECORDER_MAX_TRADES: z.coerce.number().int().min(1).max(300).default(20),

    PRENEWS_WINDOW_SEC: z.coerce.number().int().min(60).max(86_400).default(900),
    PRENEWS_TOP_BUYERS: z.coerce.number().int().min(1).max(20).default(5),
    PRENEWS_LARGE_TRADE_USD: z.coerce.number().positive().default(1000),
    PRENEWS_POLL_INTERVAL_SEC: z.coerce.number().int().min(1).default(300),
    PRENEWS_BUFFER_SPAN_SEC: z.coerce.number().int().min(120).max(86_400).default(7_200),
    PRENEWS_POOLS_PER_TOKEN: z.coerce.number().int().min(1).max(5).default(2),
    PRENEWS_MAX_POOLS: z.coerce.number().int().min(1).max(100).default(10),
    PRENEWS_POLL_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(3),
  })
  .refine((env) => env.PRENEWS_BUFFER_SPAN_SEC >= 2 * env.PRENEWS_WINDOW_SEC, {
    path: ['PRENEWS_BUFFER_SPAN_SEC'],
    message: 'must hold the window and the baseline before it',
  })
  .refine((env) => env.PRENEWS_POLL_INTERVAL_SEC >= env.COINGECKO_CACHE_TTL_SEC, {
    path: ['PRENEWS_POLL_INTERVAL_SEC'],
    message: 'must not be shorter than the response cache, or a poll would read old trades',
  });

export type Config = ReturnType<typeof buildConfig>;

function buildConfig(env: z.infer<typeof envSchema>) {
  return {
    demoMode: env.DEMO_MODE,
    dataDir: resolve(REPO_ROOT, env.MOVERS_DATA_DIR),
    fixturesDir: env.MOVERS_FIXTURES_DIR,
    coingecko: {
      tier: env.COINGECKO_API_TIER,
      apiKey: env.COINGECKO_API_KEY,
      baseUrl:
        env.COINGECKO_API_TIER === 'pro' ? env.COINGECKO_PRO_BASE_URL : env.COINGECKO_DEMO_BASE_URL,
      keyHeader: env.COINGECKO_API_TIER === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key',
      siteUrl: env.COINGECKO_SITE_URL,
      terminalUrl: env.GECKOTERMINAL_SITE_URL,
      network: 'solana',
      vsCurrency: 'usd',
      priceChangeWindows: '1h,24h',
      marketsCategory: env.COINGECKO_MARKETS_CATEGORY,
      stablecoinCategory: 'stablecoins',
      /** The name a coin page lists for that category. */
      stablecoinCategoryName: 'Stablecoins',
      marketsPerPage: env.COINGECKO_MARKETS_PER_PAGE,
      topHolders: env.COINGECKO_TOP_HOLDERS,
      cacheTtlSec: env.COINGECKO_CACHE_TTL_SEC,
      /** The trades route returns 300 trades at most, from the last 24 hours. */
      tradesPageMax: 300,
      tradesLookbackSec: 86_400,
    },
    angler: {
      baseUrl: env.ANGLER_API_BASE_URL,
      apiKey: env.ANGLER_API_KEY,
      newsLimit: env.ANGLER_NEWS_LIMIT,
    },
    evidence: {
      newsMaxItems: env.EVIDENCE_NEWS_MAX_ITEMS,
      headlineMaxChars: env.EVIDENCE_HEADLINE_MAX_CHARS,
      ohlcvTimeframe: env.EVIDENCE_OHLCV_TIMEFRAME,
      ohlcvAggregate: env.EVIDENCE_OHLCV_AGGREGATE,
    },
    httpTimeoutMs: env.HTTP_TIMEOUT_MS,
    solana: {
      rpcUrl: env.SOLANA_RPC_URL,
      explorerUrl: env.SOLANA_EXPLORER_URL,
      explorerTokenPath: env.SOLANA_EXPLORER_TOKEN_PATH,
      explorerAccountPath: env.SOLANA_EXPLORER_ACCOUNT_PATH,
      explorerTxPath: env.SOLANA_EXPLORER_TX_PATH,
      tokenProgramIds: env.SOLANA_TOKEN_PROGRAM_IDS,
    },
    wallet: {
      maxMints: env.WALLET_MAX_MINTS,
      previewMaxMints: env.WALLET_PREVIEW_MAX_MINTS,
      followedFile: 'followed-wallets.json',
    },
    llm: {
      provider: env.LLM_PROVIDER,
      baseUrl: env.LLM_BASE_URL,
      apiKey: env.LLM_API_KEY,
      model: env.LLM_MODEL,
      timeoutMs: env.LLM_TIMEOUT_MS,
      maxTokens: env.LLM_MAX_TOKENS,
    },
    attribution: { coingeckoUrl: env.COINGECKO_ATTRIBUTION_URL },
    telegram: {
      botToken: env.TELEGRAM_BOT_TOKEN,
      chatId: env.TELEGRAM_CHAT_ID,
      apiBaseUrl: env.TELEGRAM_API_BASE_URL,
    },
    discord: { webhookUrl: env.DISCORD_WEBHOOK_URL },
    detector: {
      thresholdPct: env.MOVE_THRESHOLD_PCT,
      intervalSec: env.WATCH_INTERVAL_SEC,
      followedTokens: env.FOLLOWED_TOKENS,
      lookupConcurrency: env.MOVE_LOOKUP_CONCURRENCY,
      trendingDuration: '1h',
      windowsSec: { '1h': 3_600, '6h': 21_600, '24h': 86_400 },
      seenFile: 'detector-seen.json',
    },
    prenews: {
      windowSec: env.PRENEWS_WINDOW_SEC,
      topBuyers: env.PRENEWS_TOP_BUYERS,
      largeTradeUsd: env.PRENEWS_LARGE_TRADE_USD,
      pollIntervalSec: env.PRENEWS_POLL_INTERVAL_SEC,
      bufferSpanSec: env.PRENEWS_BUFFER_SPAN_SEC,
      poolsPerToken: env.PRENEWS_POOLS_PER_TOKEN,
      maxPools: env.PRENEWS_MAX_POOLS,
      pollConcurrency: env.PRENEWS_POLL_CONCURRENCY,
      bufferFile: 'prenews-trades.json',
    },
    recorder: {
      geckoTerminalApiUrl: env.GECKOTERMINAL_API_URL,
      geckoTerminalAccept: `application/json;version=${env.GECKOTERMINAL_API_VERSION}`,
      newsLookbackHours: env.RECORDER_NEWS_LOOKBACK_HOURS,
      newsLookbackSteps: env.RECORDER_NEWS_LOOKBACK_STEPS,
      maxMoves: env.RECORDER_MAX_MOVES,
      walletTradesTried: env.RECORDER_WALLET_TRADES_TRIED,
      tokenCount: env.RECORDER_TOKEN_COUNT,
      requestDelayMs: env.RECORDER_REQUEST_DELAY_MS,
      retryWaitMs: env.RECORDER_RETRY_WAIT_MS,
      maxRetries: env.RECORDER_MAX_RETRIES,
      maxPools: env.RECORDER_MAX_POOLS,
      maxTrades: env.RECORDER_MAX_TRADES,
    },
  } as const;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

/** An empty or blank variable counts as unset, so a blanked line in `.env` falls back to the default. */
function withoutBlanks(env: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    const trimmed = value?.trim();
    if (trimmed) out[name] = trimmed;
  }
  return out;
}

/** Live mode needs the Coingecko key and an LLM; demo mode runs on fixtures with no key. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(withoutBlanks(env));
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new ConfigError(`Invalid environment: ${fields}`);
  }
  const config = buildConfig(parsed.data);
  if (!config.demoMode) {
    const missing = [
      ['COINGECKO_API_KEY', config.coingecko.apiKey],
      ['LLM_API_KEY', config.llm.apiKey],
      ['LLM_MODEL', config.llm.model],
    ]
      .filter(([, value]) => !value)
      .map(([name]) => name);
    if (missing.length > 0) {
      throw new ConfigError(`DEMO_MODE=false needs: ${missing.join(', ')}`);
    }
  }
  return config;
}
