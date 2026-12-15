import type { Config } from '@angler-movers/core';
import { MS_PER_MIN } from './time.ts';

/**
 * The read-only JSON routes: one answer shape, open to any origin, kept by caches for
 * `webApi.cacheSec`, and at most `webApi.ratePerMin` requests a minute from one address. The routes
 * read the store only, so a client cannot make the agent call an outside service.
 */

// One count for every route of the process: each route is its own bundle with its own copy of this module.
const HITS_KEY = Symbol.for('angler-movers.api-hits');
const sharedHits = globalThis as Record<
  symbol,
  Map<string, { windowStart: number; count: number }> | undefined
>;
const hits = sharedHits[HITS_KEY] ?? new Map<string, { windowStart: number; count: number }>();
sharedHits[HITS_KEY] = hits;

function headers(config: Config, extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': `public, max-age=${config.webApi.cacheSec}`,
    ...extra,
  };
}

/**
 * The address of the client as the proxies in front of the app give it; one bucket when they give
 * none. A client can send its own `x-forwarded-for`, and each proxy appends to it, so only its last
 * entry, written by the nearest proxy, is trusted; Cloudflare's `cf-connecting-ip` comes first.
 */
export const clientFrom = (headers: Headers) =>
  headers.get('cf-connecting-ip')?.trim() ||
  headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ||
  headers.get('x-real-ip')?.trim() ||
  'unknown';
const clientOf = (request: Request) => clientFrom(request.headers);

/** Undefined while the client is under the limit; else the answer 429 with the seconds to wait. */
/** The code of an error body, for a client that branches on it; the sentence in `error` is for a person. */
export const ERROR_CODES = {
  badRequest: 'bad_request',
  notFound: 'not_found',
  rateLimited: 'rate_limited',
} as const;

export function rateLimited(request: Request, config: Config, now = Date.now()) {
  const client = clientOf(request);
  for (const [key, entry] of hits) {
    if (now - entry.windowStart >= MS_PER_MIN) hits.delete(key);
  }
  const entry = hits.get(client) ?? { windowStart: now, count: 0 };
  entry.count += 1;
  hits.set(client, entry);
  if (entry.count <= config.webApi.ratePerMin) return undefined;
  const retry = Math.ceil((entry.windowStart + MS_PER_MIN - now) / 1_000);
  return Response.json(
    {
      error: `More than ${config.webApi.ratePerMin} requests a minute from this address.`,
      code: ERROR_CODES.rateLimited,
    },
    { status: 429, headers: headers(config, { 'Retry-After': String(retry) }) },
  );
}

export const json = (config: Config, data: unknown) =>
  Response.json(data, { headers: headers(config) });

export const notFoundJson = (config: Config, message: string) =>
  Response.json(
    { error: message, code: ERROR_CODES.notFound },
    { status: 404, headers: headers(config) },
  );

export const badRequest = (config: Config, message: string) =>
  Response.json(
    { error: message, code: ERROR_CODES.badRequest },
    { status: 400, headers: headers(config) },
  );

/** The base address of the pages: the configured one, else the address the request came to. */
export const baseOf = (request: Request, config: Config) =>
  config.noteBaseUrl ?? new URL(request.url).origin;

/** The query of a request as a plain object, for a zod schema. */
export const queryOf = (request: Request) =>
  Object.fromEntries(new URL(request.url).searchParams.entries());

/** The address of the next page: the same query with the next offset. */
export function nextOf(request: Request, nextOffset: number | undefined): string | undefined {
  if (nextOffset === undefined) return undefined;
  const url = new URL(request.url);
  url.searchParams.set('offset', String(nextOffset));
  return `${url.pathname}${url.search}`;
}
