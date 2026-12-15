import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { ArrivedNews } from '../../sources/angler/index.ts';
import { createCoingeckoSource, type Transport } from '../../sources/coingecko/index.ts';
import { NOTE_FORMATS } from '../../store/format.ts';
import { failureLine } from '../../util/net/failure.ts';
import { HttpError } from '../../util/net/http.ts';
import { stablecoinCategory } from '../../util/stablecoin.ts';
import { createNewsArrival } from '../index.ts';
import type { SubjectField } from '../subject/subject-match.ts';
import type { NewsEvent } from './event.ts';
import { backfill, backfillSummary, pollOnce } from './poll.ts';
import { createProcessor, type SkipKind } from './process.ts';
import { openSeenStore } from './seen.ts';

const config = loadConfig({});
const KEY = 'angler-test-key';
const NO_LOG = { warn: () => undefined };
const rules = {
  titleRules: config.arrival.titleRules,
  duplicateWindowSec: config.arrival.duplicateWindowSec,
};

const COIN_BASE = { categories: [], links: { homepage: [], twitter_screen_name: null } };
const coin = (id: string, symbol: string, rank: number | null, name = id) => ({
  id,
  symbol,
  name,
  market_cap_rank: rank,
});
const page = (
  id: string,
  symbol: string,
  rank: number,
  home: string,
  platforms: Record<string, string>,
  name = id,
  categories: string[] = [],
) => ({
  ...coin(id, symbol, rank, name),
  ...COIN_BASE,
  categories,
  asset_platform_id: home,
  platforms,
});

/**
 * DUP: two ranked native Solana coins share the symbol. MISS: only an unranked one. OFF: not on
 * Solana. SAME: the real coin (Ethereum, rank 5) and a Solana copycat of the same name and symbol.
 * BRG: a coin native to Ethereum with a Solana mint. USD: the same, in a stablecoin category.
 */
const PAGES: Record<string, unknown> = {
  '/search?query=ONE': { coins: [coin('one', 'ONE', 10)] },
  '/search?query=DUP': { coins: [coin('dup-a', 'DUP', 20), coin('dup-b', 'DUP', 30)] },
  '/search?query=MISS': { coins: [coin('miss', 'MISS', null)] },
  '/search?query=OFF': { coins: [coin('off', 'OFF', 40)] },
  '/search?query=SAME': {
    coins: [coin('same-real', 'SAME', 5, 'Same'), coin('same-copy', 'SAME', 900, 'Same')],
  },
  '/search?query=TWO': { coins: [coin('two', 'TWO', 11)] },
  '/coins/two': page('two', 'TWO', 11, 'solana', { solana: 'MintTwo' }),
  '/search?query=BRG': { coins: [coin('brg', 'BRG', 7)] },
  '/search?query=USD': { coins: [coin('usd', 'USD', 6)] },
  '/search?query=USDN': { coins: [coin('usdn', 'USDN', 8)] },
  '/coins/usdn': page('usdn', 'USDN', 8, 'solana', { solana: 'MintUsdn' }, 'usdn', ['Stablecoins']),
  '/coins/one': page('one', 'ONE', 10, 'solana', { solana: 'MintOne' }),
  '/coins/dup-a': page('dup-a', 'DUP', 20, 'solana', { solana: 'MintA' }),
  '/coins/dup-b': page('dup-b', 'DUP', 30, 'solana', { solana: 'MintB' }),
  '/coins/off': page('off', 'OFF', 40, 'ethereum', { ethereum: '0xabc' }),
  '/coins/same-real': page('same-real', 'SAME', 5, 'ethereum', { ethereum: '0xdef' }, 'Same'),
  '/coins/same-copy': page('same-copy', 'SAME', 900, 'solana', { solana: 'MintCopy' }, 'Same'),
  '/coins/brg': page('brg', 'BRG', 7, 'ethereum', { ethereum: '0x1', solana: 'MintBrg' }),
  '/coins/usd': page('usd', 'USD', 6, 'ethereum', { ethereum: '0x2', solana: 'MintUsd' }, 'usd', [
    'Stablecoins',
    'Solana Ecosystem',
  ]),
};

const transport: Transport = async (request) => {
  const key = request.path === '/search' ? `/search?query=${request.query.query}` : request.path;
  const page = PAGES[key];
  if (!page) throw new HttpError(404, request.path, 'coingecko');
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

function harness(
  detail?: (id: number) => Promise<ArrivedNews | undefined>,
  subjectFields: readonly SubjectField[] = [],
) {
  const events: NewsEvent[] = [];
  const info: string[] = [];
  const warn: string[] = [];
  const debug: string[] = [];
  const build = async () =>
    createProcessor({
      source: createCoingeckoSource(config, transport),
      network: 'solana',
      stablecoin: stablecoinCategory('stablecoin'),
      lookupConcurrency: 2,
      subjectFields,
      ...rules,
      seen: await openSeenStore(join(dir, 'seen.json'), 24, NO_LOG),
      emit: (event) => void events.push(event),
      log: {
        info: (m) => void info.push(m),
        warn: (m) => void warn.push(m),
        debug: (m) => void debug.push(m),
      },
      detail,
    });
  return { events, info, warn, debug, build };
}

describe('news processor: the subject rule', () => {
  const rows: [string, Partial<ArrivedNews>, SubjectField[], boolean][] = [
    ['the symbol is in the title', { title: 'ONE jumps after a launch' }, ['title'], true],
    [
      'the title is about something else',
      { title: 'Latency of perpetual venues' },
      ['title'],
      false,
    ],
    ['the symbol is inside a longer word', { title: 'PHONE sales rise' }, ['title'], false],
    ['the symbol in lowercase is not a ticker', { title: 'one more day' }, ['title'], false],
    [
      'the name is in the title, in any case',
      { title: 'One ships a launch', coinNames: { ONE: 'one' } },
      ['title'],
      true,
    ],
    [
      'only the summary names it, and summary is checked',
      { summary: 'ONE rises' },
      ['title', 'summary'],
      true,
    ],
    [
      'only the summary names it, and only title is checked',
      { summary: 'ONE rises' },
      ['title'],
      false,
    ],
    ['the rule is off', { title: 'Latency of perpetual venues' }, [], true],
    [
      'only a later sentence of the summary names it',
      { summary: 'A venue changes its fees. ONE is one of twelve coins listed.' },
      ['title', 'summary'],
      false,
    ],
  ];
  it.each(rows)('%s', async (_name, extra, fields, emitted) => {
    const h = harness(undefined, fields);
    const process = await h.build();
    await process(news(1, ['ONE'], { title: 'Plain', ...extra }));
    expect(h.events).toHaveLength(emitted ? 1 : 0);
    if (!emitted) expect(h.debug.join()).toMatch(/not the subject|mentioned in passing/);
  });
});

describe('news processor: Angler entities (#170)', () => {
  it('skips a tag whose symbol is a primary entity of another asset, with the reason, once', async () => {
    const h = harness(undefined, ['title']);
    const process = await h.build();
    const item = news(1, ['ONE'], {
      title: 'ONE LAUNCHES A MODEL, CUTS TOKEN PRICES 30%',
      coinNames: { ONE: 'one' },
      entities: [
        { type: 'equity', name: 'One Corp', symbol: 'ONE', role: 'primary' },
        { type: 'coin', name: 'one', symbol: 'ONE', role: 'primary' },
      ],
    });
    await process(item);
    await process(item);
    expect(h.events).toEqual([]);
    expect(h.debug).toEqual(['whoknew: news 1 ONE skipped: ONE is One Corp here']);
  });

  it('emits the tag when the coin is a primary entity and nothing else is', async () => {
    const h = harness(undefined, ['title']);
    const process = await h.build();
    await process(
      news(2, ['ONE'], {
        title: 'ONE ships a launch',
        coinNames: { ONE: 'one' },
        entities: [{ type: 'coin', name: 'one', symbol: 'ONE', role: 'primary' }],
      }),
    );
    expect(h.events.map((event) => event.symbol)).toEqual(['ONE']);
  });
});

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
    expect(h.debug.join('\n')).toMatch(/DUP skipped: DUP matches several Solana tokens/);
    expect(h.debug.filter((m) => m.includes('skipped'))).toHaveLength(4);
  });

  it('maps a tag only to the coin of the name Angler gives, and skips a tag with no name', async () => {
    const h = harness();
    const process = await h.build();
    await process(news(1, ['ONE', 'OFF'], { coinNames: { ONE: 'Bitcoin', OFF: 'Off' } }));
    await process(news(2, ['DUP', 'ONE'], { coinNames: { DUP: 'dup-b' } }));
    expect(h.events.map((e) => [e.newsId, e.symbol, e.mint])).toEqual([[2, 'DUP', 'MintB']]);
    expect(h.debug).toEqual([
      'whoknew: news 1 ONE skipped: no ranked CoinGecko coin named Bitcoin',
      'whoknew: news 1 OFF skipped: the coin named Off has no Solana mint',
      'whoknew: news 2 ONE skipped: Angler names no coin for the tag',
    ]);
  });

  it('maps only the best ranked coin of a name, so a same-name copycat never wins', async () => {
    const h = harness();
    const process = await h.build();
    await process(news(1, ['SAME'], { coinNames: { SAME: 'Same' } }));
    expect(h.events).toEqual([]);
    expect(h.debug).toEqual([
      'whoknew: news 1 SAME skipped: the coin named Same has no Solana mint',
    ]);
  });

  it.each([
    ['BRG', 'CoinGecko lists the home chain of the coin named brg as ethereum, not solana'],
    ['USD', 'the coin named usd is a stablecoin'],
  ])('skips %s with a reason that says only what CoinGecko lists', async (symbol, reason) => {
    const h = harness();
    const process = await h.build();
    await process(news(1, [symbol], { coinNames: { [symbol]: symbol.toLowerCase() } }));
    expect(h.events).toEqual([]);
    expect(h.debug).toEqual([`whoknew: news 1 ${symbol} skipped: ${reason}`]);
  });

  it('saves the decision before the handler runs and reads the detail once for each item', async () => {
    let saved = false;
    let lookups = 0;
    const path = join(dir, 'seen.json');
    const process = createProcessor({
      source: createCoingeckoSource(config, transport),
      network: 'solana',
      stablecoin: stablecoinCategory('stablecoin'),
      lookupConcurrency: 2,
      subjectFields: [],
      ...rules,
      seen: await openSeenStore(path, 24, NO_LOG),
      emit: async () => {
        saved = (await readFile(path, 'utf8')).includes('1:ONE');
      },
      log: { info: () => undefined, warn: () => undefined, debug: () => undefined },
      detail: async () => {
        lookups++;
        return undefined;
      },
    });
    await process(news(1, ['ONE', 'TWO']));
    expect(saved).toBe(true);
    expect(lookups).toBe(1);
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
    expect(h.debug.filter((m) => m.includes('flagged late'))).toHaveLength(2);
  });

  it('does not process a decided item again, also after a restart', async () => {
    const first = harness();
    await (await first.build())(news(1, ['ONE', 'DUP']));
    const second = harness();
    const process = await second.build();
    await process(news(1, ['ONE', 'DUP']));
    expect(first.events).toHaveLength(1);
    expect(second.events).toHaveLength(0);
    expect(second.debug).toHaveLength(0);
  });

  it('decides again an item decided under an older note format, and not one decided under the current', async () => {
    const at = new Date().toISOString();
    const seen = [
      { key: '1:ONE', at, format: NOTE_FORMATS.whoknew - 1 },
      { key: '2:ONE', at, format: NOTE_FORMATS.whoknew },
      { key: '3:ONE', at },
    ];
    await writeFile(join(dir, 'seen.json'), JSON.stringify({ seen }));
    const first = harness();
    const process = await first.build();
    for (const id of [1, 2, 3]) await process(news(id, ['ONE']));
    expect(first.events.map((e) => e.newsId)).toEqual([1, 3]);

    const second = harness();
    const again = await second.build();
    for (const id of [1, 2, 3]) await again(news(id, ['ONE']));
    expect(second.events).toEqual([]);
  });

  it('keeps an item undecided when CoinGecko fails, so the next poll tries again', async () => {
    const h = harness();
    const broken: Transport = async () => {
      throw new HttpError(503, '/search', 'coingecko');
    };
    const process = createProcessor({
      source: createCoingeckoSource(config, broken),
      network: 'solana',
      stablecoin: stablecoinCategory('stablecoin'),
      lookupConcurrency: 2,
      subjectFields: [],
      ...rules,
      seen: await openSeenStore(join(dir, 'seen.json'), 24, NO_LOG),
      emit: (event) => void h.events.push(event),
      log: { info: () => undefined, warn: () => undefined, debug: () => undefined },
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
      stablecoin: stablecoinCategory('stablecoin'),
      lookupConcurrency: 2,
      subjectFields: [],
      ...rules,
      seen: await openSeenStore(undefined, 24, NO_LOG),
      emit: () => Promise.reject(new Error('analysis down')),
      log: { info: () => undefined, warn: (m) => void warn.push(m), debug: () => undefined },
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
          items: [
            { id: 5 },
            { ...item(6, ['ONE']), published_at: '2026-12-08T13:00:00+03:00' },
            item(4, ['ONE'], true),
            item(3, []),
            item(2, ['DUP', 'ONE']),
            item(1, ['ONE']),
          ],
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
      log: {
        info: (m: string) => void h.info.push(m),
        warn: (m: string) => void h.warn.push(m),
        debug: (m: string) => void h.debug.push(m),
      },
    };
    const now = new Date('2026-12-08T10:05:00Z');
    await pollOnce(options, now);
    await pollOnce(options, now);

    expect(h.events.map((e) => [e.newsId, e.symbol, e.publishedAt])).toEqual([
      [1, 'ONE', '2026-12-08T10:00:00Z'],
      [2, 'ONE', '2026-12-08T10:00:00Z'],
      [6, 'ONE', '2026-12-08T10:00:00.000Z'],
    ]);
    expect(h.warn.filter((m) => m.includes('1 poll items left out'))).toHaveLength(2);
    await expect(pollOnce(options, now, AbortSignal.abort())).rejects.toThrow();
    const url = new URL(requests[0]?.url ?? '', baseUrl);
    expect(url.pathname).toBe('/v1/news');
    expect(url.searchParams.get('from')).toBe('2026-12-08T09:55:00.000Z');
    expect(url.searchParams.get('limit')).toBe('50');
    expect(requests.every((r) => r.auth === `Bearer ${KEY}`)).toBe(true);
    expect(h.warn.filter((m) => m.includes('more than 50 items'))).toHaveLength(2);
  });
});

describe('watch with a key that Angler rejects (#222)', () => {
  it.each([401, 403])(
    'stops with the HTTP %i of the first read, once, and names the key',
    async (status) => {
      const requests: string[] = [];
      const server = createServer((request, response) => {
        requests.push(request.url ?? '');
        response.statusCode = status;
        response.end('{}');
      });
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const rejecting = loadConfig({
        DEMO_MODE: 'false',
        COINGECKO_API_KEY: 'cg-test-key',
        LLM_API_KEY: 'llm-test-key',
        LLM_MODEL: 'test-model',
        ANGLER_API_KEY: KEY,
        ANGLER_API_BASE_URL: `http://127.0.0.1:${port}`,
        MOVERS_DATA_DIR: dir,
      });
      const lines: string[] = [];
      const debugged: string[] = [];
      const log = {
        info: (m: string) => void lines.push(m),
        warn: (m: string) => void lines.push(m),
        debug: (m: string) => void debugged.push(m),
      };
      const arrival = createNewsArrival(
        rejecting,
        () => undefined,
        log,
        createCoingeckoSource(config, transport),
      );

      const error = await arrival.run(new AbortController().signal).catch((e: unknown) => e);
      await new Promise<void>((done) => server.close(() => done()));

      expect(failureLine(error)).toBe(
        `Angler rejected the key (HTTP ${status}). Check ANGLER_API_KEY.`,
      );
      expect(lines.filter((m) => m.includes('poll failed'))).toEqual([]);
      expect(lines.filter((m) => m.includes('realtime'))).toEqual([]);
      expect(debugged).toEqual(['whoknew: realtime stopped']);
    },
  );
});

describe('backfill against a fake Angler server', () => {
  it('reads the window newest page first, follows a cut page back, and repeats nothing on a second run', async () => {
    const item = (id: number, publishedAt: string, coins: string[]) => ({
      id,
      url: `https://example.com/${id}`,
      title: `news ${id}`,
      coins,
      importance_score: 10,
      published_at: publishedAt,
      ingested_at: publishedAt,
      entities: coins.map((symbol) => ({ type: 'coin', name: symbol.toLowerCase(), symbol })),
    });
    const newer = [item(4, '2026-12-08T09:00:00Z', ['ONE']), item(3, '2026-12-08T08:00:00Z', [])];
    const older = [
      item(2, '2026-12-08T07:00:00Z', ['ONE']),
      item(1, '2026-12-07T23:00:00Z', ['ONE']),
    ];
    const urls: URL[] = [];
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? '', 'http://x');
      urls.push(url);
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify(
          url.searchParams.has('to') ? { items: older } : { items: newer, next_cursor: 'more' },
        ),
      );
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const address = server.address();
      const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
      const h = harness();
      const process = await h.build();
      const options = {
        angler: { baseUrl, apiKey: KEY, timeoutMs: 2_000 },
        intervalMs: 1,
        lookbackMs: 24 * 3_600_000,
        limit: 2,
        backfillMaxItems: 100,
        process,
        log: {
          info: (m: string) => void h.info.push(m),
          warn: (m: string) => void h.warn.push(m),
          debug: (m: string) => void h.debug.push(m),
        },
      };
      const now = new Date('2026-12-08T10:00:00Z');
      await backfill(options, now);
      await backfill(options, now);
      await backfill({ ...options, backfillMaxItems: 3 }, now);

      expect(h.events.map((e) => e.newsId)).toEqual([4, 2, 1]);
      expect(urls.map((u) => [u.searchParams.get('from'), u.searchParams.get('to')])).toEqual([
        ['2026-12-07T10:00:00.000Z', null],
        ['2026-12-07T10:00:00.000Z', '2026-12-08T08:00:00.000Z'],
        ['2026-12-07T10:00:00.000Z', null],
        ['2026-12-07T10:00:00.000Z', '2026-12-08T08:00:00.000Z'],
        ['2026-12-07T10:00:00.000Z', null],
        ['2026-12-07T10:00:00.000Z', '2026-12-08T08:00:00.000Z'],
      ]);
      // #177: one summary line per start, with what was read and what became of it; the cap stops the read.
      expect(h.info.filter((m) => m.includes('backfill read'))).toEqual([
        'whoknew: backfill read 4 news items of the last 24 hours, the oldest published 7 Dec 2026, 23:00 UTC: 3 events sent to analysis (each is analysed after WHOKNEW_ANALYSIS_DELAY_SEC), 0 items already decided, 0 tags skipped',
        'whoknew: backfill read 4 news items of the last 24 hours, the oldest published 7 Dec 2026, 23:00 UTC: 0 events sent to analysis (each is analysed after WHOKNEW_ANALYSIS_DELAY_SEC), 3 items already decided, 0 tags skipped',
        'whoknew: backfill read 3 news items of the last 24 hours, the oldest published 8 Dec 2026, 07:00 UTC: 0 events sent to analysis (each is analysed after WHOKNEW_ANALYSIS_DELAY_SEC), 2 items already decided, 0 tags skipped; stopped at the cap of 3 items, older ones not read',
      ]);
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
    }
  });
});

describe('backfill summary', () => {
  it('counts the skipped tags by reason, the most frequent first', () => {
    const skip = (reason: SkipKind) => ({ kind: 'skip', reason }) as const;
    const decisions = [
      skip('not the subject'),
      skip('no Solana mint'),
      skip('not the subject'),
      skip('another asset is primary'),
      { kind: 'event' } as const,
    ];
    expect(
      backfillSummary(decisions, 12, {
        hours: 24,
        maxItems: 20_000,
        oldest: '2026-12-08T04:10:00Z',
      }),
    ).toBe(
      'whoknew: backfill read 12 news items of the last 24 hours, the oldest published 8 Dec 2026, 04:10 UTC: 1 events sent to analysis (each is analysed after WHOKNEW_ANALYSIS_DELAY_SEC), 0 items already decided, 4 tags skipped (not the subject 2, another asset is primary 1, no Solana mint 1)',
    );
  });
});

describe('seen store', () => {
  const warnings: string[] = [];
  const log = { warn: (m: string) => void warnings.push(m) };
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

  beforeEach(async () => {
    warnings.length = 0;
    dir = await mkdtemp(join(tmpdir(), 'whoknew-seen-'));
  });

  it('forgets a decision older than the ttl and keeps a newer one', async () => {
    const path = join(dir, 'seen.json');
    const seen = [
      { key: '1:OLD', at: hoursAgo(30), format: NOTE_FORMATS.whoknew },
      { key: '2:NEW', at: hoursAgo(2), format: NOTE_FORMATS.whoknew },
    ];
    await writeFile(path, JSON.stringify({ seen }));
    const store = await openSeenStore(path, 24, log);
    expect([store.has('1:OLD'), store.has('2:NEW')]).toEqual([false, true]);
    await store.add('3:ADDED');
    const saved = JSON.parse(await readFile(path, 'utf8')).seen.map((e: { key: string }) => e.key);
    expect(saved).toEqual(['2:NEW', '3:ADDED']);
    expect(warnings).toEqual([]);
  });

  it.each([
    ['not valid JSON', '{nope'],
    ['does not match its schema', JSON.stringify({ seen: [{ key: 1 }] })],
  ])('moves a damaged file aside (%s) instead of overwriting it', async (why, text) => {
    const path = join(dir, 'seen.json');
    await writeFile(path, text);
    const store = await openSeenStore(path, 24, log);
    expect(store.has('1:ONE')).toBe(false);
    await store.add('1:ONE');
    expect(await readFile(`${path}.bad`, 'utf8')).toBe(text);
    expect(JSON.parse(await readFile(path, 'utf8')).seen).toHaveLength(1);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain(why);
  });
});

describe('news processor: what is not an event (#352)', () => {
  const at = (minutes: number) =>
    new Date(Date.parse('2026-12-08T10:00:00Z') + minutes * 60_000).toISOString();

  it.each([
    ['GME fell 14.8% in 24 hours', 'price alert or market recap'],
    ['PENG rises 10.7% in 24 hours', 'price alert or market recap'],
    ['PENG 24小时下跌10.4%', 'price alert or market recap'],
    [
      'ONE up +15.76%, BTC -4.20%, Coin of The Day - Daily Market Update for Dec 11',
      'price alert or market recap',
    ],
    ['What is USDG?', 'explainer'],
    ['TURTLE: What is USDG?', 'explainer'],
    ['Bitget Stablecoin Earn Month: three reasons to explore', 'promotion'],
    ['Binance Alpha runs a second airdrop round', 'promotion'],
  ])('skips "%s" as a %s, with the reason', async (title, kind) => {
    const h = harness();
    await (await h.build())(news(1, ['ONE'], { title }));
    expect(h.events).toEqual([]);
    expect(h.debug).toEqual([`whoknew: news 1 ONE skipped: the title reads as a ${kind}`]);
  });

  it.each([
    'Carnegie Mellon study finds at least 17% of Pump.fun trades were wash trading',
    'Kamino Q3 Token Holder Report',
    'Meteora launches DLMM Pro liquidity management platform on Solana',
    'OKX will support the PNUT token migration and delist the perpetual contract on December 14.',
  ])('keeps "%s"', async (title) => {
    const h = harness();
    await (await h.build())(news(1, ['ONE'], { title }));
    expect(h.events).toHaveLength(1);
  });

  it('merges a second item of one story into the first, by link or by title, within the window only', async () => {
    const h = harness();
    const process = await h.build();
    await process(
      news(1, ['ONE'], { title: 'What a launch', url: 'https://a.test/post', publishedAt: at(0) }),
    );
    await process(
      news(2, ['ONE'], {
        title: 'Why a launch!',
        url: 'https://a.test/post?utm=x',
        publishedAt: at(1),
      }),
    );
    await process(
      news(3, ['ONE'], {
        title: 'WHAT a launch?',
        url: 'https://b.test/other',
        publishedAt: at(2),
      }),
    );
    await process(
      news(4, ['ONE'], {
        title: 'What a launch',
        url: 'https://c.test/later',
        publishedAt: at(120),
      }),
    );
    await process(
      news(5, ['TWO'], { title: 'What a launch', url: 'https://a.test/post', publishedAt: at(3) }),
    );
    expect(h.events.map((e) => [e.newsId, e.symbol])).toEqual([
      [1, 'ONE'],
      [4, 'ONE'],
      [5, 'TWO'],
    ]);
    expect(h.debug.filter((m) => m.includes('same story'))).toHaveLength(2);
  });

  it('skips an item that Angler says repeats another', async () => {
    const h = harness();
    await (await h.build())(news(1, ['ONE'], { unique: false }));
    expect(h.events).toEqual([]);
    expect(h.debug.join()).toContain('Angler says the item repeats another');
  });

  it('skips a stablecoin that is native to Solana', async () => {
    const h = harness();
    await (await h.build())(news(1, ['USDN'], { title: 'Four USDN pairs go live' }));
    expect(h.events).toEqual([]);
    expect(h.debug.join()).toContain('is a stablecoin');
  });
});
