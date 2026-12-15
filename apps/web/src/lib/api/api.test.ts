import type { Config } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { clientFrom, rateLimited } from './api.ts';

describe('clientFrom', () => {
  it.each([
    [{ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' }, '203.0.113.7'],
    [{ 'x-forwarded-for': '198.51.100.1, 192.0.2.9' }, '192.0.2.9'],
    [{ 'x-forwarded-for': '192.0.2.9' }, '192.0.2.9'],
    [{ 'x-real-ip': '192.0.2.4' }, '192.0.2.4'],
    [{}, 'unknown'],
  ])('reads %j as %s', (fields, client) => {
    expect(clientFrom(new Headers(fields))).toBe(client);
  });
});

describe('rateLimited', () => {
  const config = { webApi: { cacheSec: 60, ratePerMin: 2 } } as Config;

  it('keeps one bucket for a client that forges a new x-forwarded-for on each request', async () => {
    const now = Date.now();
    const forged = (n: number) =>
      new Request('http://localhost/api/moves', {
        headers: {
          'cf-connecting-ip': '203.0.113.50',
          'x-forwarded-for': `10.0.0.${n}, 198.51.100.50`,
        },
      });
    expect(rateLimited(forged(1), config, now)).toBeUndefined();
    expect(rateLimited(forged(2), config, now)).toBeUndefined();
    const limited = rateLimited(forged(3), config, now);
    expect(limited?.status).toBe(429);
    expect(await limited?.json()).toMatchObject({ code: 'rate_limited' });
    expect(limited?.headers.get('Retry-After')).toMatch(/^\d+$/);
  });
});
