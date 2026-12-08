import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { errorName } from './error-name.ts';
import { failureLine } from './failure.ts';
import { fetchJson, HttpError, type Service, UnreachableError } from './http.ts';

afterEach(() => vi.unstubAllGlobals());

const ROUTE =
  '/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=50&page=1';

describe('failureLine', () => {
  it.each([
    [
      'coingecko',
      401,
      'CoinGecko rejected the key (HTTP 401). Check COINGECKO_API_KEY and COINGECKO_API_TIER.',
    ],
    [
      'coingecko',
      400,
      'CoinGecko refused the request (HTTP 400). Check that COINGECKO_API_TIER matches the key.',
    ],
    ['coingecko', 429, 'CoinGecko limited the calls (HTTP 429). Run again later.'],
    ['angler', 403, 'Angler rejected the key (HTTP 403). Check ANGLER_API_KEY.'],
    ['angler', 400, 'Angler answered HTTP 400.'],
    [
      'llm',
      401,
      'The language model rejected the key (HTTP 401). Check LLM_API_KEY and LLM_MODEL.',
    ],
    ['solana', 503, 'Solana RPC is not answering (HTTP 503). Run again later.'],
  ] as [Service, number, string][])(
    '%s HTTP %i is one line that names the service and the fix',
    (service, status, line) => {
      expect(failureLine(new HttpError(status, ROUTE, service))).toBe(line);
    },
  );

  it('says which setting to check when a service cannot be reached', () => {
    expect(failureLine(new UnreachableError('llm'))).toBe(
      'The language model could not be reached. Check LLM_BASE_URL.',
    );
  });

  it('leaves the setting out of the line when asked, for a public page', () => {
    expect(failureLine(new HttpError(401, ROUTE, 'coingecko'), { fix: false })).toBe(
      'CoinGecko rejected the key (HTTP 401).',
    );
    expect(failureLine(new UnreachableError('llm'), { fix: false })).toBe(
      'The language model could not be reached.',
    );
  });

  it('has no line for an error that is not a service call', () => {
    expect(failureLine(new Error('boom'))).toBeUndefined();
  });
});

describe('errorName', () => {
  it('keeps the HTTP status of a failed call in a log line, and never the route', () => {
    expect(errorName(new HttpError(429, ROUTE, 'llm'))).toBe('HttpError 429');
    expect(errorName(new Error('x'))).toBe('Error');
  });
});

describe('fetchJson', () => {
  it('fails with the service, and with no route in the line the user reads', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 401 }));
    const error = await fetchJson('https://x.test/y', z.unknown(), ROUTE, 'coingecko', 1000).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(HttpError);
    expect(failureLine(error)).not.toContain('/coins');
  });

  it('reports a network failure as the service being unreachable, not as a fetch TypeError', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    await expect(
      fetchJson('https://x.test/y', z.unknown(), '/y', 'angler', 1000),
    ).rejects.toBeInstanceOf(UnreachableError);
  });
});
