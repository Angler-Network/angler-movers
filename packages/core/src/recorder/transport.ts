import type { z } from 'zod';
import { type Config, ConfigError } from '../config.ts';
import { fetchJson, HttpError } from '../http.ts';
import { endpointOf, type Request, type Transport } from '../sources/coingecko/index.ts';

export type OnchainProvider = 'coingecko' | 'geckoterminal';

const ONCHAIN_PREFIX = '/onchain';
const TOO_MANY_REQUESTS = 429;
/** GeckoTerminal answers with the newest response version unless the client names one. */
const GECKOTERMINAL_ACCEPT = 'application/json;version=20230302';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Where the recorder reads. With a Coingecko key every route comes from Coingecko. Without one the
 * public API refuses the onchain routes (HTTP 401), so those come from GeckoTerminal's public API,
 * which serves the same data in the same shape; the other routes stay on the keyless Coingecko API.
 */
function target(config: Config, request: Request<z.ZodType>) {
  const { apiKey, baseUrl, keyHeader } = config.coingecko;
  const endpoint = endpointOf(request);
  if (apiKey) {
    return {
      url: `${baseUrl}${endpoint}`,
      headers: { accept: 'application/json', [keyHeader]: apiKey },
    };
  }
  if (request.path.startsWith(ONCHAIN_PREFIX)) {
    return {
      url: `${config.recorder.geckoTerminalApiUrl}${endpoint.slice(ONCHAIN_PREFIX.length)}`,
      headers: { accept: GECKOTERMINAL_ACCEPT },
    };
  }
  return { url: `${baseUrl}${endpoint}`, headers: { accept: 'application/json' } };
}

export function onchainProvider(config: Config): OnchainProvider {
  return config.coingecko.apiKey ? 'coingecko' : 'geckoterminal';
}

/**
 * A live transport for the recorder only: one request at a time with a pause after each, a wait and
 * a retry on HTTP 429, and one response per route for the whole run. The app's live transport keeps
 * its own key check and is not used here.
 */
export function recordingTransport(config: Config): Transport {
  const { apiKey, tier } = config.coingecko;
  if (!apiKey && tier !== 'demo') {
    throw new ConfigError('Recording without a Coingecko key needs COINGECKO_API_TIER=demo');
  }
  const { requestDelayMs, retryWaitMs, maxRetries } = config.recorder;
  const answers = new Map<string, Promise<unknown>>();
  let queue: Promise<unknown> = Promise.resolve();

  async function fetchWithRetry<S extends z.ZodType>(request: Request<S>): Promise<z.infer<S>> {
    const { url, headers } = target(config, request);
    for (let attempt = 0; ; attempt++) {
      try {
        return await fetchJson(url, request.schema, endpointOf(request), config.httpTimeoutMs, {
          headers,
        });
      } catch (error) {
        const limited = error instanceof HttpError && error.status === TOO_MANY_REQUESTS;
        if (!limited || attempt >= maxRetries) throw error;
        await sleep(retryWaitMs);
      }
    }
  }

  return <S extends z.ZodType>(request: Request<S>): Promise<z.infer<S>> => {
    const key = target(config, request).url;
    const known = answers.get(key);
    if (known) return known as Promise<z.infer<S>>;
    const run = queue.then(() => fetchWithRetry(request));
    queue = run.then(
      () => sleep(requestDelayMs),
      () => sleep(requestDelayMs),
    );
    answers.set(key, run);
    run.catch(() => answers.delete(key));
    return run;
  };
}
