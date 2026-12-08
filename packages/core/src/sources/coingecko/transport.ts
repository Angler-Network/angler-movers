import type { z } from 'zod';
import type { Config } from '../../config.ts';
import { readFixture } from '../../fixtures.ts';
import { fetchJson } from '../../http.ts';

export interface Request<S extends z.ZodType> {
  path: string;
  query: Record<string, string | number>;
  schema: S;
  /** Where the response lives in demo mode, relative to the Coingecko fixtures directory. */
  fixture: string;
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

/** Calls Coingecko and keeps each response in memory for `cacheTtlSec` at most. */
export function liveTransport(config: Config): Transport {
  const { baseUrl, apiKey, keyHeader, cacheTtlSec } = config.coingecko;
  const { httpTimeoutMs } = config;
  const cache = new Map<string, { expiresAt: number; value: unknown }>();

  return async <S extends z.ZodType>(request: Request<S>): Promise<z.infer<S>> => {
    const endpoint = endpointOf(request);
    const cached = cache.get(endpoint);
    if (cached && cached.expiresAt > Date.now()) return cached.value as z.infer<S>;

    const headers: Record<string, string> = { accept: 'application/json' };
    if (apiKey) headers[keyHeader] = apiKey;
    const value = await fetchJson(
      `${baseUrl}${endpoint}`,
      request.schema,
      endpoint,
      httpTimeoutMs,
      { headers },
    );
    cache.set(endpoint, { expiresAt: Date.now() + cacheTtlSec * 1000, value });
    return value;
  };
}

export function fixtureTransport(root: string): Transport {
  return (request) => readFixture(root, request.fixture, request.schema);
}
