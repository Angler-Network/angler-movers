import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { HttpError } from '../http.ts';
import type { ArrivedNews } from '../sources/angler/index.ts';
import { createCoingeckoSource, type Transport } from '../sources/coingecko/index.ts';
import type { NewsEvent } from './event.ts';
import { pollOnce } from './poll.ts';
import { createProcessor } from './process.ts';
import { openSeenStore } from './seen.ts';

const config = loadConfig({});
const KEY = 'angler-test-key';

const COIN_BASE = { categories: [], links: { homepage: [], twitter_screen_name: null } };
const coin = (id: string, symbol: string, rank: number | null) => ({
  id,
  symbol,
  name: id,
  market_cap_rank: rank,
});

/** Two ranked Solana coins share DUP; ONE has one; MISS has only an unranked one; OFF is not on Solana. */
const PAGES: Record<string, unknown> = {
  '/search?query=ONE': { coins: [coin('one', 'ONE', 10)] },
  '/search?query=DUP': { coins: [coin('dup-a', 'DUP', 20), coin('dup-b', 'DUP', 30)] },
  '/search?query=MISS': { coins: [coin('miss', 'MISS', null)] },
  '/search?query=OFF': { coins: [coin('off', 'OFF', 40)] },
  '/coins/one': { ...coin('one', 'ONE', 10), ...COIN_BASE, platforms: { solana: 'MintOne' } },
  '/coins/dup-a': { ...coin('dup-a', 'DUP', 20), ...COIN_BASE, platforms: { solana: 'MintA' } },
  '/coins/dup-b': { ...coin('dup-b', 'DUP', 30), ...COIN_BASE, platforms: { solana: 'MintB' } },
  '/coins/off': { ...coin('off', 'OFF', 40), ...COIN_BASE, platforms: { ethereum: '0xabc' } },
};

const transport: Transport = async (request) => {
  const key = request.path === '/search' ? `/search?query=${request.query.query}` : request.path;
  const page = PAGES[key];
  if (!page) throw new HttpError(404, request.path);
  return request.schema.parse(page);
};

const news = (id: number, coins: string[], extra: Partial<ArrivedNews> = {}): ArrivedNews => ({
  id,
  title: `news ${id}`,
  url: `https://example.com/${id}`,
  publishedAt: '2026-12-08T10:00:00Z',
  coins,
  ...extra,
});

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'whoknew-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function harness(detail?: (id: number) => Promise<ArrivedNews | undefined>) {
  const events: NewsEvent[] = [];
  const info: string[] = [];
  const warn: string[] = [];
  const build = async () =>
    createProcessor({
      source: createCoingeckoSource(config, transport),
      network: 'solana',
      lookupConcurrency: 2,
      seen: await openSeenStore(join(dir, 'seen.json'), 24),
      emit: (event) => void events.push(event),
      log: { info: (m) => void info.push(m), warn: (m) => void warn.push(m) },
      detail,
    });
  return { events, info, warn, build };
}

describe('news processor', () => {
  it('emits one event per tag that maps to a mint and skips the others with a reason', async () => {
    const h = harness();
    const process = await h.build();
    await process(news(1, ['ONE', 'DUP', 'MISS', 'OFF', 'NOPE']));
    expect(h.events).toEqual([
      {
        newsId: 1,
        title: 'news 1',
        url: 'https://example.com/1',
        publishedAt: '2026-12-08T10:00:00Z',
        ingestedAt: undefined,
        mint: 'MintOne',
        symbol: 'ONE',
      },
    ]);
    expect(h.info.join('\n')).toMatch(/DUP skipped: DUP matches several Solana tokens/);
    expect(h.info.filter((m) => m.includes('skipped'))).toHaveLength(4);
  });

  it('maps a tag only to the coin of the name Angler gives, and skips a tag with no name', async () => {
    const h = harness();
    const process = await h.build();
    await process(news(1, ['ONE', 'OFF'], { coinNames: { ONE: 'Bitcoin', OFF: 'Off' } }));
    await process(news(2, ['DUP', 'ONE'], { coinNames: { DUP: 'dup-b' } }));
    expect(h.events.map((e) => [e.newsId, e.symbol, e.mint])).toEqual([[2, 'DUP', 'MintB']]);
    expect(h.info).toEqual([
      'whoknew: news 1 ONE skipped: no ranked Coingecko coin named Bitcoin with a Solana mint',
      'whoknew: news 1 OFF skipped: no ranked Coingecko coin named Off with a Solana mint',
      'whoknew: news 2 ONE skipped: Angler names no coin for the tag',
    ]);
  });

  it('skips a late item and reads the ingest time of the others from the detail route', async () => {
    const detail = async (id: number) =>
      news(id, ['ONE'], { ingestedAt: '2026-12-08T10:00:40Z', late: id === 2 });
    const h = harness(detail);
    const process = await h.build();
    await process(news(1, ['ONE']));
    await process(news(2, ['ONE']));
    await process(news(3, ['ONE'], { late: true }));
    expect(h.events.map((e) => [e.newsId, e.ingestedAt])).toEqual([[1, '2026-12-08T10:00:40Z']]);
    expect(h.info.filter((m) => m.includes('flagged late'))).toHaveLength(2);
  });

  it('does not process a decided item again, also after a restart', async () => {
    const first = harness();
    await (await first.build())(news(1, ['ONE', 'DUP']));
    const second = harness();
    const process = await second.build();
    await process(news(1, ['ONE', 'DUP']));
    expect(first.events).toHaveLength(1);
    expect(second.events).toHaveLength(0);
    expect(second.info).toHaveLength(0);
  });

  it('keeps an item undecided when Coingecko fails, so the next poll tries again', async () => {
    const h = harness();
    const broken: Transport = async () => {
      throw new HttpError(503, '/search');
    };
    const process = createProcessor({
      source: createCoingeckoSource(config, broken),
      network: 'solana',
      lookupConcurrency: 2,
      seen: await openSeenStore(join(dir, 'seen.json'), 24),
      emit: (event) => void h.events.push(event),
      log: { info: () => undefined, warn: () => undefined },
    });
    await expect(process(news(1, ['ONE']))).rejects.toThrow('HTTP 503');
    await (await h.build())(news(1, ['ONE']));
    expect(h.events).toHaveLength(1);
  });

  it('logs a failing handler and does not run the item again', async () => {
    const warn: string[] = [];
    const process = createProcessor({
      source: createCoingeckoSource(config, transport),
      network: 'solana',
      lookupConcurrency: 2,
      seen: await openSeenStore(undefined, 24),
      emit: () => Promise.reject(new Error('analysis down')),
      log: { info: () => undefined, warn: (m) => void warn.push(m) },
    });
    await process(news(1, ['ONE']));
    await process(news(1, ['ONE']));
    expect(warn).toEqual(['whoknew: handler failed for news 1 ONE: analysis down']);
  });
});

describe('poll against a fake Angler server', () => {
  let server: Server;
  let baseUrl: string;
  const requests: { url: string; auth: string | undefined }[] = [];

  const item = (id: number, coins: string[], late = false) => ({
    id,
    url: `https://example.com/${id}`,
    title: `news ${id}`,
    coins,
    importance_score: 10,
    published_at: '2026-12-08T10:00:00Z',
    ingested_at: '2026-12-08T10:00:30Z',
    entities: coins.map((symbol) => ({ type: 'coin', name: symbol.toLowerCase(), symbol })),
    ...(late ? { late: true } : {}),
  });

  beforeEach(async () => {
    requests.length = 0;
    server = createServer((request, response) => {
      requests.push({ url: request.url ?? '', auth: request.headers.authorization });
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({
          items: [item(4, ['ONE'], true), item(3, []), item(2, ['DUP', 'ONE']), item(1, ['ONE'])],
          next_cursor: 'more',
        }),
      );
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  });
  afterEach(() => new Promise<void>((done) => server.close(() => done())));

  it('processes the window oldest first, once, and warns when the page is truncated', async () => {
    const h = harness();
    const process = await h.build();
    const options = {
      angler: { baseUrl, apiKey: KEY, timeoutMs: 2_000 },
      intervalMs: 1,
      lookbackMs: 600_000,
      limit: 50,
      process,
      log: { info: (m: string) => void h.info.push(m), warn: (m: string) => void h.warn.push(m) },
    };
    const now = new Date('2026-12-08T10:05:00Z');
    await pollOnce(options, now);
    await pollOnce(options, now);

    expect(h.events.map((e) => [e.newsId, e.symbol, e.ingestedAt])).toEqual([
      [1, 'ONE', '2026-12-08T10:00:30Z'],
      [2, 'ONE', '2026-12-08T10:00:30Z'],
    ]);
    const url = new URL(requests[0]?.url ?? '', baseUrl);
    expect(url.pathname).toBe('/v1/news');
    expect(url.searchParams.get('from')).toBe('2026-12-08T09:55:00.000Z');
    expect(url.searchParams.get('limit')).toBe('50');
    expect(requests.every((r) => r.auth === `Bearer ${KEY}`)).toBe(true);
    expect(h.warn.filter((m) => m.includes('more than 50 items'))).toHaveLength(2);
  });
});
