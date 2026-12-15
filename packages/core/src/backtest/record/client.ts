import type { z } from 'zod';
import type { Config } from '../../config/config.ts';
import { fetchJson, HttpError } from '../../util/net/http.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import type { Budget } from './budget.ts';

const TOO_MANY_REQUESTS = 429;
const RETRIES = 3;
const RETRY_WAIT_MS = 20_000;
const SEC_PER_MIN_MS = 60 * MS_PER_SEC;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Hands out start times at most `perMin` a minute, however many tasks are in flight, so concurrent
 * readers share one rate that stays under the limit of the key.
 */
function createLimiter(perMin: number) {
  const gapMs = SEC_PER_MIN_MS / perMin;
  let next = 0;
  return async (): Promise<void> => {
    const now = Date.now();
    const start = Math.max(now, next);
    next = start + gapMs;
    await sleep(start - now);
  };
}

export interface Client {
  get<S extends z.ZodType>(
    path: string,
    query: Record<string, string | number>,
    schema: S,
  ): Promise<z.infer<S>>;
}

/** Every call is counted before it is made, paced, validated against its schema, and retried after HTTP 429. */
export function createClient(config: Config, budget: Budget): Client {
  const { baseUrl, apiKey, keyHeader } = config.coingecko;
  if (!apiKey) throw new Error('COINGECKO_API_KEY is empty: the recorder needs the Pro key');
  const wait = createLimiter(config.backtest.requestsPerMin);

  return {
    async get(path, query, schema) {
      const params = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
      const endpoint = `${path}?${params}`;
      for (let attempt = 0; ; attempt++) {
        budget.spend();
        await wait();
        try {
          return await fetchJson(
            `${baseUrl}${endpoint}`,
            schema,
            endpoint,
            'coingecko',
            config.httpTimeoutMs,
            { headers: { accept: 'application/json', [keyHeader]: apiKey } },
          );
        } catch (error) {
          const limited = error instanceof HttpError && error.status === TOO_MANY_REQUESTS;
          if (!limited || attempt >= RETRIES) throw error;
          await sleep(RETRY_WAIT_MS);
        }
      }
    },
  };
}
