import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { errorName } from '../error-name.ts';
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
      'The language model rejected the key (HTTP 401). Check LLM_API_KEY, LLM_MODEL and LLM_BASE_URL (most servers need the path /v1).',
    ],
    [
      'llm',
      404,
      'The language model answered HTTP 404: the model or the route does not exist. Check LLM_BASE_URL (most servers need the path /v1) and LLM_MODEL.',
    ],
    ['solana', 503, 'Solana RPC is not answering (HTTP 503). Run again later.'],
  ] as [Service, number, string][])(
    '%s HTTP %i is one line that names the service and the fix',
    (service, status, line) => {
      expect(failureLine(new HttpError(status, ROUTE, service))).toBe(line);
    },
  );

  it.each([
    [
      429,
      'Rate limit hit',
      'The language model limited the calls (HTTP 429): Rate limit hit. Run again later.',
    ],
    [
      503,
      'OAuth token expired',
      'The language model is not answering (HTTP 503): OAuth token expired.',
    ],
    [400, 'Bad field', 'The language model answered HTTP 400: Bad field.'],
  ] as [number, string, string][])(
    'quotes the provider sentence for HTTP %i, and says "later" only where waiting helps',
    (status, detail, line) => {
      expect(failureLine(new HttpError(status, 'the model', 'llm', detail))).toBe(line);
    },
  );

  it('leaves the provider sentence out of a public line', () => {
    expect(
      failureLine(new HttpError(503, 'the model', 'llm', 'OAuth token expired'), { fix: false }),
    ).toBe('The language model is not answering (HTTP 503). Run again later.');
  });

  it('says which setting to check when a service cannot be reached', () => {
    expect(failureLine(new UnreachableError('llm'))).toBe(
      'The language model could not be reached. Check LLM_BASE_URL.',
    );
  });

  it('says a timeout is a timeout, and that a keyed node is the fix for the Solana RPC', () => {
    expect(failureLine(new UnreachableError('solana', true))).toBe(
      'Solana RPC did not answer in time. Set a keyed SOLANA_RPC_URL: the public node is slow for a wallet with many token accounts.',
    );
    expect(failureLine(new UnreachableError('solana', true), { fix: false })).toBe(
      'Solana RPC did not answer in time.',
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
  it('reports a body that stalls past the time limit as a timeout of the service', async () => {
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => ({
      ok: true,
      json: () =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
        ),
    }));
    const error = await fetchJson('https://x.test/y', z.unknown(), '/y', 'solana', 20).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(UnreachableError);
    expect((error as UnreachableError).timedOut).toBe(true);
  });

  it('fails with the service, and with no route in the line the user reads', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 401 }));
    const error = await fetchJson('https://x.test/y', z.unknown(), ROUTE, 'coingecko', 1000).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(HttpError);
    expect(failureLine(error)).not.toContain('/coins');
  });

  it('words a 200 answer that is not JSON without the route or the query (issue 175)', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>Maintenance</html>', { status: 200 }));
    const error = await fetchJson('https://x.test/y', z.unknown(), ROUTE, 'coingecko', 1000).catch(
      (e) => e,
    );
    expect(failureLine(error)).toBe(
      'CoinGecko answered with a page that is not data (maintenance?). Run again later.',
    );
    expect(failureLine(error, { fix: false })).toBe(
      'CoinGecko answered with a page that is not data (maintenance?).',
    );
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
