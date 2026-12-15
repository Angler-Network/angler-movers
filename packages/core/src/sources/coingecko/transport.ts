import type { z } from 'zod';
import { type Config, ConfigError } from '../../config/config.ts';
import { readFixture } from '../../util/files/fixtures.ts';
import { fetchJson } from '../../util/net/http.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import { createTtlCache } from './cache.ts';

export interface Request<S extends z.ZodType> {
  path: string;
  query: Record<string, string | number>;
  schema: S;
  /** Where the response lives in demo mode, relative to the CoinGecko fixtures directory. */
  fixture: string;
  /** Skip the response cache: the caller states how old the data is. */
  fresh?: boolean;
}

/** Loads one validated response. The live and fixture transports are the only two. */
export type Transport = <S extends z.ZodType>(request: Request<S>) => Promise<z.infer<S>>;

function queryString(query: Request<z.ZodType>['query']): string {
  const params = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
  return params.size > 0 ? `?${params}` : '';
}

/** The route as a reader can look it up in the docs: no host and no key. */
export function endpointOf(request: Request<z.ZodType>): string {
  return `${request.path}${queryString(request.query)}`;
}

/** Calls CoinGecko and keeps each response in memory for `cacheTtlSec` at most. */
export function liveTransport(config: Config): Transport {
  const { baseUrl, apiKey, keyHeader, cacheTtlSec } = config.coingecko;
  const { httpTimeoutMs } = config;
  if (!apiKey) throw new ConfigError('COINGECKO_API_KEY is empty: live mode needs it');
  const cache = createTtlCache<unknown>(cacheTtlSec * MS_PER_SEC);

  return async <S extends z.ZodType>(request: Request<S>): Promise<z.infer<S>> => {
    const endpoint = endpointOf(request);
    const cached = request.fresh ? undefined : cache.get(endpoint);
    if (cached !== undefined) return cached as z.infer<S>;

    const value = await fetchJson(
      `${baseUrl}${endpoint}`,
      request.schema,
      endpoint,
      'coingecko',
      httpTimeoutMs,
      {
        headers: { accept: 'application/json', [keyHeader]: apiKey },
      },
    );
    cache.set(endpoint, value);
    return value;
  };
}

/** A transport that counts the requests that reach it, a cache hit of the inner one included: the count is never lower than the calls made. */
export function countCalls(inner: Transport): { transport: Transport; count: () => number } {
  let calls = 0;
  return {
    transport: (request) => {
      calls++;
      return inner(request);
    },
    count: () => calls,
  };
}

export function fixtureTransport(root: string): Transport {
  return (request) => readFixture(root, request.fixture, request.schema);
}
