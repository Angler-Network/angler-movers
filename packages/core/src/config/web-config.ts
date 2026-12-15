import { z } from 'zod';

/** Env variables of the web view: page sizes, cache times, the JSON routes and the links to the docs. */
export const webEnvShape = {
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
  // Graded notes the track record page lists; the hit rate counts every graded note.
  GRADES_PAGE_SIZE: z.coerce.number().int().min(5).max(500).default(50),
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
};

type WebEnv = z.infer<z.ZodObject<typeof webEnvShape>>;

export function buildWebConfig(env: WebEnv) {
  return {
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
  } as const;
}
