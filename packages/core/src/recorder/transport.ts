import type { z } from 'zod';
import { type Config, ConfigError } from '../config.ts';
import { fetchJson } from '../http.ts';
import { endpointOf, type Request, type Transport } from '../sources/coingecko/index.ts';
import type { Pacer } from './pace.ts';

export type OnchainProvider = 'coingecko' | 'geckoterminal';

const ONCHAIN_PREFIX = '/onchain';
/** GeckoTerminal answers with the newest response version unless the client names one. */
const GECKOTERMINAL_ACCEPT = 'application/json;version=20230302';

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
 * A live transport for the recorder only: requests go through the shared pacer, and each route is
 * asked once per run. The app's live transport keeps its own key check and is not used here.
 */
export function recordingTransport(config: Config, pacer: Pacer): Transport {
  const { apiKey, tier } = config.coingecko;
  if (!apiKey && tier !== 'demo') {
    throw new ConfigError('Recording without a Coingecko key needs COINGECKO_API_TIER=demo');
  }
  const answers = new Map<string, Promise<unknown>>();

  return <S extends z.ZodType>(request: Request<S>): Promise<z.infer<S>> => {
    const { url, headers } = target(config, request);
    const known = answers.get(url);
    if (known) return known as Promise<z.infer<S>>;
    const run = pacer(() =>
      fetchJson(url, request.schema, endpointOf(request), config.httpTimeoutMs, { headers }),
    );
    answers.set(url, run);
    run.catch(() => answers.delete(url));
    return run;
  };
}
