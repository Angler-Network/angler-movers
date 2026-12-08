import { z } from 'zod';

const flag = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const optionalSecret = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

const envSchema = z.object({
  DEMO_MODE: flag.default(true),
  MOVERS_DATA_DIR: z.string().default('data'),
  MOVERS_FIXTURES_DIR: z.string().optional(),

  COINGECKO_API_TIER: z.enum(['pro', 'demo']).default('pro'),
  COINGECKO_API_KEY: optionalSecret,
  COINGECKO_PRO_BASE_URL: z.url().default('https://pro-api.coingecko.com/api/v3'),
  COINGECKO_DEMO_BASE_URL: z.url().default('https://api.coingecko.com/api/v3'),

  ANGLER_API_BASE_URL: z.url().default('https://api.angler.network'),
  ANGLER_API_KEY: optionalSecret,

  SOLANA_RPC_URL: z.url().default('https://api.mainnet-beta.solana.com'),

  LLM_BASE_URL: z.url().optional(),
  LLM_API_KEY: optionalSecret,
  LLM_MODEL: z.string().optional(),

  TELEGRAM_BOT_TOKEN: optionalSecret,
  TELEGRAM_CHAT_ID: z.string().optional(),
  DISCORD_WEBHOOK_URL: optionalSecret,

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
    ),
});

export type Config = ReturnType<typeof buildConfig>;

function buildConfig(env: z.infer<typeof envSchema>) {
  return {
    demoMode: env.DEMO_MODE,
    dataDir: env.MOVERS_DATA_DIR,
    fixturesDir: env.MOVERS_FIXTURES_DIR,
    coingecko: {
      tier: env.COINGECKO_API_TIER,
      apiKey: env.COINGECKO_API_KEY,
      baseUrl:
        env.COINGECKO_API_TIER === 'pro' ? env.COINGECKO_PRO_BASE_URL : env.COINGECKO_DEMO_BASE_URL,
      keyHeader: env.COINGECKO_API_TIER === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key',
    },
    angler: { baseUrl: env.ANGLER_API_BASE_URL, apiKey: env.ANGLER_API_KEY },
    solana: { rpcUrl: env.SOLANA_RPC_URL },
    llm: { baseUrl: env.LLM_BASE_URL, apiKey: env.LLM_API_KEY, model: env.LLM_MODEL },
    telegram: { botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID },
    discord: { webhookUrl: env.DISCORD_WEBHOOK_URL },
    detector: {
      thresholdPct: env.MOVE_THRESHOLD_PCT,
      intervalSec: env.WATCH_INTERVAL_SEC,
      followedTokens: env.FOLLOWED_TOKENS,
    },
  } as const;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

/** Live mode needs the Coingecko key and an LLM; demo mode runs on fixtures with no key. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new ConfigError(`Invalid environment: ${fields}`);
  }
  const config = buildConfig(parsed.data);
  if (!config.demoMode) {
    const missing = [
      ['COINGECKO_API_KEY', config.coingecko.apiKey],
      ['LLM_BASE_URL', config.llm.baseUrl],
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
