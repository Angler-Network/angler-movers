import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { alertsEnvShape, buildAlertsConfig } from '../alerts/config.ts';
import {
  arrivalEnvSchema,
  buildArrivalConfig,
  reconnectRangeHolds,
  seenOutlivesBackfill,
  seenOutlivesPoll,
} from '../arrival/env.ts';
import { type BacktestConfig, backtestEnvShape, buildBacktestConfig } from '../backtest/config.ts';
import { buildEarlyConfig, earlyEnvShape } from '../early-active/config.ts';
import { buildSilentConfig, silentEnvShape } from '../evidence/silent/config.ts';
import { CallModelError, loadCallModel, loadResults } from '../grade/call-model.ts';
import { buildGradeConfig, gradeEnvShape } from '../grade/config.ts';
import { backtestModelEnvShape, buildBacktestModelConfig } from '../grade/model/config.ts';
import type { ModelFile } from '../grade/model/file.ts';
import type { Results } from '../grade/results-schema.ts';
import { buildPrenewsConfig, prenewsEnvShape } from '../prenews/config.ts';
import { buildRecorderConfig, recorderEnvShape } from '../recorder/config.ts';
import { buildSolanaConfig, solanaEnvShape } from '../sources/solana/config.ts';
import { buildStatusConfig, statusEnvShape } from '../status/config.ts';
import { base58Address } from '../util/address.ts';
import { SEC_PER_MIN } from '../util/time.ts';
import { withoutTrailingSlash } from '../util/url.ts';
import {
  buildWhoKnewConfig,
  spanHoldsBaselineAndDelay,
  whoKnewEnvShape,
} from '../whoknew/config.ts';
import { csvList } from './env-schema.ts';
import { buildSiteConfig, siteEnvShape } from './site-config.ts';

/** A relative data dir is read from the repo root, so the CLI and the web app share one store. */
/** The variable that sets each edge, for an error that names it. */
const BACKTEST_VARIABLES = {
  sizeFlatPct: 'BACKTEST_SIZE_FLAT_PCT',
  sizeLargePct: 'BACKTEST_SIZE_LARGE_PCT',
  crashPct: 'BACKTEST_CRASH_PCT',
} as const;

const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

const flag = z
  .string()
  .transform((v) => v.toLowerCase())
  .pipe(z.enum(['true', 'false', '1', '0']))
  .transform((v) => v === 'true' || v === '1');

const optionalSecret = z.string().optional();

const envSchema = z
  .object({
    ...arrivalEnvSchema.shape,
    DEMO_MODE: flag.default(true),
    MOVERS_DATA_DIR: z.string().default('data'),
    MOVERS_VERBOSE: flag.default(false),
    // Set by the image build (GitHub Actions passes the commit); `/api/health` reports it.
    MOVERS_COMMIT: z.string().min(1).default('unknown'),
    MOVERS_FIXTURES_DIR: z.string().optional(),

    COINGECKO_API_TIER: z.enum(['pro', 'demo']).default('pro'),
    COINGECKO_API_KEY: optionalSecret,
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

    ANGLER_API_BASE_URL: z.url().default('https://api.angler.network'),
    ANGLER_API_KEY: optionalSecret,
    // The public page of the Angler feed: no page of one coin exists, so a source links this one.
    ANGLER_NEWS_PAGE_URL: z.url().default('https://news.angler.network/news'),
    ANGLER_NEWS_LIMIT: z.coerce.number().int().min(1).max(200).default(20),
    // A story that names a token without a coin tag counts only when the name is not common in the feed:
    // the name is searched over the days before the move, up to the limit, and dropped at or above the hits.
    ANGLER_NAME_BASELINE_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    ANGLER_NAME_BASELINE_LIMIT: z.coerce.number().int().min(1).max(200).default(100),
    ANGLER_NAME_COMMON_HITS: z.coerce.number().int().min(1).max(200).default(20),
    ANGLER_NAME_CONTEXT_WORDS: csvList(
      'token,coin,crypto,cryptocurrency,solana,defi,dex,swap,swaps,perps,perpetuals,airdrop,staking,memecoin,blockchain,onchain,exchange,listing,stablecoin,wallet,dao',
    ),
    // The wait before the one retry of a news read that timed out or got HTTP 429 or 5xx.
    ANGLER_RETRY_DELAY_MS: z.coerce.number().int().min(0).max(30_000).default(2000),

    EVIDENCE_NEWS_MAX_ITEMS: z.coerce.number().int().min(1).max(20).default(5),
    EVIDENCE_INSIGHT_MAX_ITEMS: z.coerce.number().int().min(0).max(10).default(3),
    EVIDENCE_HEADLINE_MAX_CHARS: z.coerce.number().int().min(20).max(500).default(200),
    // A market cap more than this many times the fully diluted value of the Solana mint is the value of the coin on all chains: the note shows the value of the mint instead.
    EVIDENCE_CAP_MAX_OVER_FDV: z.coerce.number().min(1).max(100).default(1.5),

    LLM_PROVIDER: z.enum(['openai', 'anthropic']).default('openai'),
    LLM_BASE_URL: z.url().optional(),
    LLM_API_KEY: optionalSecret,
    LLM_MODEL: z.string().optional(),
    LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
    LLM_MAX_TOKENS: z.coerce.number().int().positive().default(1024),
    // OpenAI-compatible servers only: stream the reply, so a slow reply is not cut by the wait for its
    // first byte and a proxy does not drop an idle connection. LLM_TIMEOUT_MS is then the longest gap
    // between two parts. Off by default: turn it on for a server whose long replies fail to connect.
    LLM_STREAM: z
      .string()
      .transform((v) => v.toLowerCase())
      .pipe(z.enum(['true', 'false', '1', '0']))
      .transform((v) => v === 'true' || v === '1')
      .default(false),
    // A call that could not reach the model (no answer, a dropped connection) is made again this many
    // times, after LLM_RETRY_BACKOFF_MS, then twice that.
    LLM_CONNECT_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
    LLM_RETRY_BACKOFF_MS: z.coerce.number().int().min(0).max(60_000).default(2_000),
    // Model calls that run at once in one process (the watcher, the Who knew watcher, the CLI or the
    // web view). More wait for a free place; they do not fail.
    LLM_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(3).default(2),

    COINGECKO_SITE_URL: z.url().default('https://www.coingecko.com'),
    // The reference page of a route that has no public page to show its figure, such as a wallet's profit and loss.
    COINGECKO_DOCS_URL: z.url().default('https://docs.coingecko.com/reference'),
    COINGECKO_ATTRIBUTION_URL: z.url().default('https://www.coingecko.com/en/api/'),
    // Where the web view sends a visitor to learn how Who knew notes are written.
    WEB_WHOKNEW_DOCS_URL: z
      .url()
      .default(
        'https://github.com/Angler-Network/angler-movers/blob/main/docs/features.md#who-knew-watcher',
      ),

    // The page for agents (MCP, JSON routes, how to cite): /llms.txt links it.
    WEB_AGENTS_DOCS_URL: z
      .url()
      .default('https://github.com/Angler-Network/angler-movers/blob/main/docs/agents.md'),

    TELEGRAM_BOT_TOKEN: optionalSecret,
    TELEGRAM_CHAT_ID: z.string().optional(),
    // Checked where a note is posted (channel-urls.ts): a typo here must not stop a command that posts nothing.
    TELEGRAM_API_BASE_URL: z.string().default('https://api.telegram.org'),
    DISCORD_WEBHOOK_URL: z.string().optional(),

    // Where the web view of a note lives. A channel with a short limit links to it. Optional.
    // A local web view (http://localhost:3000) is a valid place for anyone who runs it themselves.
    NOTE_BASE_URL: z
      .url({
        protocol: /^https?$/,
        error: 'must be an http or https URL, for example https://movers.example.com',
      })
      .optional(),
    // Rows of a list in the web view; "Show more" adds this many. A long list is slow and long on a phone.
    WEB_PAGE_SIZE: z.coerce.number().int().min(5).max(500).default(30),
    // Rows of the heavy Who knew lists (repeat early buyers, early buyers active): each row holds its events, so a page of them is long to send.
    WEB_WHOKNEW_PAGE_SIZE: z.coerce.number().int().min(5).max(500).default(20),
    // Earlier buys a card of the early buyers list names; a wallet that bought before many news items has one sentence for each. The MCP tool early_buyers_active returns all.
    WEB_EARLY_EARLIER_SHOWN: z.coerce.number().int().min(0).max(100).default(3),
    // Seconds a web process keeps the repeat early buyers report and the CoinGecko lines of its wallets. A visit past it is served the kept copy while a new one is built; 0 builds it on every visit.
    WEB_REPORT_CACHE_SEC: z.coerce.number().int().min(0).max(3_600).default(60),
    // Seconds a web process keeps what the pages read from the store and CoinGecko (the home page, the lists of notes and of Who knew notes). A visit past it is served the kept copy while a new one is built; 0 builds it on every visit.
    WEB_HOME_CACHE_SEC: z.coerce.number().int().min(0).max(3_600).default(15),
    // A list card keeps this many characters of Angler's English summary of a post that is not in English; the note page holds the whole text.
    WEB_CARD_SUMMARY_CHARS: z.coerce.number().int().min(40).max(1_000).default(120),
    // The JSON routes under /api: seconds a client or a cache may keep an answer, and requests one address may make in a minute.
    WEB_API_CACHE_SEC: z.coerce.number().int().min(0).max(3_600).default(60),
    WEB_MARKET_CACHE_SEC: z.coerce.number().int().min(30).max(3_600).default(300),
    WEB_API_RATE_PER_MIN: z.coerce.number().int().min(1).max(10_000).default(60),
    // The token search lists at most this many coins, and reads at most WEB_TOKEN_SEARCH_LOOKUPS coin pages of CoinGecko to find which have a Solana address.
    WEB_TOKEN_SEARCH_MAX: z.coerce.number().int().min(1).max(20).default(5),
    WEB_TOKEN_SEARCH_LOOKUPS: z.coerce.number().int().min(1).max(50).default(10),
    // Seconds between two reads of the agent's live steps on the home page.
    WEB_AGENT_REFRESH_SEC: z.coerce.number().int().min(2).max(300).default(10),
    // "Why did this token move?" on the home page: a visitor starts at most one new note in this many
    // seconds, at most this many notes are written at once, and the page reads the progress this often.
    WEB_ASK_COOLDOWN_SEC: z.coerce.number().int().min(1).max(3_600).default(60),
    WEB_ASK_MAX_RUNNING: z.coerce.number().int().min(1).max(20).default(2),
    WEB_ASK_POLL_SEC: z.coerce.number().int().min(1).max(60).default(2),
    // Graded notes the track record page lists; the hit rate counts every graded note.
    GRADES_PAGE_SIZE: z.coerce.number().int().min(5).max(500).default(50),

    HTTP_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),

    MOVE_THRESHOLD_PCT: z.coerce.number().positive().default(15),
    // A move must also be at least this many times the usual change of the token over its window (the
    // median over MOVE_USUAL_DAYS days of hour candles), so a volatile token's ordinary swing is no move.
    MOVE_USUAL_MULTIPLE: z.coerce.number().min(0).default(3),
    MOVE_USUAL_DAYS: z.coerce.number().int().min(2).max(41).default(7),
    WATCH_INTERVAL_SEC: z.coerce.number().int().positive().default(300),
    FOLLOWED_TOKENS: csvList('').pipe(z.array(base58Address)),
    MOVE_LOOKUP_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(4),
    MOVE_MIN_RESERVE_USD: z.coerce.number().min(0).default(10_000),
    MOVE_MIN_VOLUME_SHARE: z.coerce.number().min(0).max(1).default(0.01),
    MOVE_MARKET_SHARE: z.coerce.number().min(0).max(1).default(0.5),

    ...recorderEnvShape,
    ...prenewsEnvShape,
    ...silentEnvShape,
    ...whoKnewEnvShape,
    ...earlyEnvShape,
    ...alertsEnvShape,
    ...siteEnvShape,
    ...gradeEnvShape,
    ...backtestEnvShape,
    ...backtestModelEnvShape,
    ...solanaEnvShape,
    ...statusEnvShape,
  })
  .refine(seenOutlivesPoll, {
    path: ['WHOKNEW_SEEN_TTL_HOURS'],
    message: 'must cover WHOKNEW_POLL_LOOKBACK_SEC',
  })
  .refine(seenOutlivesBackfill, {
    path: ['WHOKNEW_SEEN_TTL_HOURS'],
    message: 'must cover WHOKNEW_BACKFILL_HOURS',
  })
  .refine(reconnectRangeHolds, {
    path: ['WHOKNEW_RECONNECT_MAX_MS'],
    message: 'must not be below WHOKNEW_RECONNECT_MIN_MS',
  })
  .refine(spanHoldsBaselineAndDelay, {
    path: ['PRENEWS_BUFFER_SPAN_SEC'],
    message:
      'must hold the window and the baseline before it, and the longer of the wait before a note (WHOKNEW_ANALYSIS_DELAY_SEC) and the price-after horizon (WHOKNEW_AFTER_HORIZON_SEC)',
  })
  .refine((env) => env.BACKTEST_SIZE_FLAT_PCT < env.BACKTEST_SIZE_LARGE_PCT, {
    path: ['BACKTEST_SIZE_LARGE_PCT'],
    message: 'must be above BACKTEST_SIZE_FLAT_PCT',
  });
export type Config = ReturnType<typeof buildConfig>;

type Env = z.infer<typeof envSchema>;

function buildCoingeckoConfig(env: Env) {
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

function buildAnglerConfig(env: Env) {
  return {
    baseUrl: env.ANGLER_API_BASE_URL,
    apiKey: env.ANGLER_API_KEY,
    newsLimit: env.ANGLER_NEWS_LIMIT,
    nameBaselineDays: env.ANGLER_NAME_BASELINE_DAYS,
    nameBaselineLimit: env.ANGLER_NAME_BASELINE_LIMIT,
    nameCommonHits: env.ANGLER_NAME_COMMON_HITS,
    nameContextWords: env.ANGLER_NAME_CONTEXT_WORDS,
    retryDelayMs: env.ANGLER_RETRY_DELAY_MS,
    newsPageUrl: env.ANGLER_NEWS_PAGE_URL,
  } as const;
}

function buildEvidenceConfig(env: Env) {
  return {
    newsMaxItems: env.EVIDENCE_NEWS_MAX_ITEMS,
    insightMaxItems: env.EVIDENCE_INSIGHT_MAX_ITEMS,
    headlineMaxChars: env.EVIDENCE_HEADLINE_MAX_CHARS,
    capMaxOverFdv: env.EVIDENCE_CAP_MAX_OVER_FDV,
    poolMinReserveUsd: env.MOVE_MIN_RESERVE_USD,
    poolMinVolumeShare: env.MOVE_MIN_VOLUME_SHARE,
    marketShare: env.MOVE_MARKET_SHARE,
  } as const;
}

function buildLlmConfig(env: Env) {
  return {
    provider: env.LLM_PROVIDER,
    baseUrl: env.LLM_BASE_URL,
    apiKey: env.LLM_API_KEY,
    model: env.LLM_MODEL,
    timeoutMs: env.LLM_TIMEOUT_MS,
    maxTokens: env.LLM_MAX_TOKENS,
    stream: env.LLM_STREAM,
    connectRetries: env.LLM_CONNECT_RETRIES,
    retryBackoffMs: env.LLM_RETRY_BACKOFF_MS,
    maxConcurrency: env.LLM_MAX_CONCURRENCY,
  } as const;
}

function buildDetectorConfig(env: Env) {
  return {
    thresholdPct: env.MOVE_THRESHOLD_PCT,
    usualMultiple: env.MOVE_USUAL_MULTIPLE,
    usualDays: env.MOVE_USUAL_DAYS,
    intervalSec: env.WATCH_INTERVAL_SEC,
    followedTokens: env.FOLLOWED_TOKENS,
    lookupConcurrency: env.MOVE_LOOKUP_CONCURRENCY,
    trendingDuration: '1h',
    windowsSec: { '1h': 3_600, '6h': 21_600, '24h': 86_400 },
    seenFile: 'detector-seen.json',
  } as const;
}

function buildConfig(env: Env) {
  const backtest = buildBacktestConfig(env, REPO_ROOT);
  const callFiles = callFilesOf(env, backtest);
  return {
    demoMode: env.DEMO_MODE,
    commit: env.MOVERS_COMMIT,
    dataDir: resolve(REPO_ROOT, env.MOVERS_DATA_DIR),
    verbose: env.MOVERS_VERBOSE,
    fixturesDir: env.MOVERS_FIXTURES_DIR,
    coingecko: buildCoingeckoConfig(env),
    angler: buildAnglerConfig(env),
    arrival: buildArrivalConfig(env),
    evidence: buildEvidenceConfig(env),
    httpTimeoutMs: env.HTTP_TIMEOUT_MS,
    llm: buildLlmConfig(env),
    attribution: { coingeckoUrl: env.COINGECKO_ATTRIBUTION_URL },
    noteBaseUrl: env.NOTE_BASE_URL,
    webPageSize: env.WEB_PAGE_SIZE,
    webWhoKnewPageSize: env.WEB_WHOKNEW_PAGE_SIZE,
    webEarlyEarlierShown: env.WEB_EARLY_EARLIER_SHOWN,
    webReportCacheSec: env.WEB_REPORT_CACHE_SEC,
    webHomeCacheSec: env.WEB_HOME_CACHE_SEC,
    webCardSummaryChars: env.WEB_CARD_SUMMARY_CHARS,
    webApi: { cacheSec: env.WEB_API_CACHE_SEC, ratePerMin: env.WEB_API_RATE_PER_MIN },
    webMarket: { cacheSec: env.WEB_MARKET_CACHE_SEC },
    webTokenSearch: { max: env.WEB_TOKEN_SEARCH_MAX, lookups: env.WEB_TOKEN_SEARCH_LOOKUPS },
    gradesPageSize: env.GRADES_PAGE_SIZE,
    whoKnewDocsUrl: env.WEB_WHOKNEW_DOCS_URL,
    agentsDocsUrl: env.WEB_AGENTS_DOCS_URL,
    telegram: {
      botToken: env.TELEGRAM_BOT_TOKEN,
      chatId: env.TELEGRAM_CHAT_ID,
      apiBaseUrl: env.TELEGRAM_API_BASE_URL,
    },
    discord: { webhookUrl: env.DISCORD_WEBHOOK_URL },
    detector: buildDetectorConfig(env),
    prenews: buildPrenewsConfig(env),
    silent: buildSilentConfig(env),
    whoKnew: buildWhoKnewConfig(env),
    early: buildEarlyConfig(env),
    alerts: buildAlertsConfig(env),
    site: buildSiteConfig(env),
    grade: {
      ...buildGradeConfig(env),
      get model() {
        return callFiles.load().model;
      },
      get results() {
        return callFiles.load().results;
      },
    },
    backtest,
    backtestModel: buildBacktestModelConfig(env),
    ...buildSolanaConfig(env),
    status: buildStatusConfig(env),
    /** The steps of the move watcher for the home page: the file, and the finished runs it keeps. */
    run: { file: 'agent-run.json', keep: 5, refreshSec: env.WEB_AGENT_REFRESH_SEC } as const,
    webAsk: {
      cooldownSec: env.WEB_ASK_COOLDOWN_SEC,
      maxRunning: env.WEB_ASK_MAX_RUNNING,
      pollSec: env.WEB_ASK_POLL_SEC,
    },
    recorder: buildRecorderConfig(env),
  } as const;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

/**
 * The models and their held-out results, read the first time a note or the page needs them. Training
 * reads the config too, and it must run when the file it writes is missing or out of date. A file that
 * cannot be used, or that was made with other edges or another candle size than the config holds,
 * stops the agent with a ConfigError: a live note is never labelled with edges the model was not
 * trained on.
 */
function callFilesOf(env: z.infer<typeof envSchema>, backtest: BacktestConfig) {
  let loaded: { model: ModelFile; results: Results } | undefined;
  function load() {
    if (loaded) return loaded;
    try {
      const results = loadResults(resolve(REPO_ROOT, env.GRADE_RESULTS_FILE));
      const model = loadCallModel(resolve(REPO_ROOT, env.GRADE_MODEL_FILE));
      const made = results.edges;
      const config = {
        sizeFlatPct: backtest.sizeFlatPct,
        sizeLargePct: backtest.sizeLargePct,
        crashPct: backtest.crashPct,
      };
      for (const [name, value] of Object.entries(config)) {
        const trained = made[name as keyof typeof config];
        if (trained !== value) {
          throw new CallModelError(
            `${BACKTEST_VARIABLES[name as keyof typeof config]} is ${value}, but the models in ${env.GRADE_RESULTS_FILE} were trained with ${trained}`,
          );
        }
      }
      // The features count candles (12 in an hour, 288 in a day): they hold for the candle size of the table only.
      if (SEC_PER_MIN * env.GRADE_CANDLE_MINUTES !== backtest.scanSec) {
        throw new CallModelError(
          `GRADE_CANDLE_MINUTES must be ${backtest.scanSec / SEC_PER_MIN}: the models were trained on candles of that size`,
        );
      }
      loaded = { model, results };
      return loaded;
    } catch (error) {
      if (error instanceof CallModelError) throw new ConfigError(error.message);
      throw error;
    }
  }
  return { load };
}

/** Each failing variable with the reason, on one line. A message never holds the value that failed. */
function issueLines(error: z.ZodError): string {
  return error.issues
    .map(
      ({ path, message }) => `${path.join('.') || 'environment'}: ${message.replace(/\s+/g, ' ')}`,
    )
    .join('; ');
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

/**
 * Live mode needs the CoinGecko key; demo mode runs on fixtures with no key. A command that writes a
 * move note (`explain`, `watch`) also needs the language model (`writesNotes`): the Who knew notes,
 * the lists, the follow and the grading use fixed rules and never call one. Where a note is written
 * without it, `createNoteModel` says what is missing.
 */
export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  { writesNotes = false }: { writesNotes?: boolean } = {},
): Config {
  const parsed = envSchema.safeParse(withoutBlanks(env));
  if (!parsed.success) {
    throw new ConfigError(`Invalid environment: ${issueLines(parsed.error)}`);
  }
  const config = buildConfig(parsed.data);
  if (!config.demoMode) {
    const missing = [
      ['COINGECKO_API_KEY', config.coingecko.apiKey],
      ...(writesNotes
        ? [
            ['LLM_API_KEY', config.llm.apiKey],
            ['LLM_MODEL', config.llm.model],
          ]
        : []),
    ]
      .filter(([, value]) => !value)
      .map(([name]) => name);
    if (missing.length > 0) {
      throw new ConfigError(`DEMO_MODE=false needs: ${missing.join(', ')}`);
    }
  }
  return config;
}
