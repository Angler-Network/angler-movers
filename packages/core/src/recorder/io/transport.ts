import type { z } from 'zod';
import { type Config, ConfigError } from '../../config/config.ts';
import { endpointOf, type Request, type Transport } from '../../sources/coingecko/index.ts';
import { fetchJson } from '../../util/net/http.ts';
import { once } from '../../util/once.ts';
import type { Pacer } from './pace.ts';

export type OnchainProvider = 'coingecko' | 'geckoterminal';

const ONCHAIN_PREFIX = '/onchain';

/**
 * Where the recorder reads. With a CoinGecko key every route comes from CoinGecko. Without one the
 * public API refuses the onchain routes (HTTP 401), so those come from GeckoTerminal's public API,
 * which serves the same data in the same shape; the other routes stay on the keyless CoinGecko API.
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
      headers: { accept: config.recorder.geckoTerminalAccept },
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
    throw new ConfigError('Recording without a CoinGecko key needs COINGECKO_API_TIER=demo');
  }
  const asked = once(
    (request: Request<z.ZodType>) => {
      const { url, headers } = target(config, request);
      return pacer(() =>
        fetchJson(url, request.schema, endpointOf(request), 'coingecko', config.httpTimeoutMs, {
          headers,
        }),
      );
    },
    (request) => target(config, request).url,
  );

  return <S extends z.ZodType>(request: Request<S>): Promise<z.infer<S>> =>
    asked(request) as Promise<z.infer<S>>;
}
