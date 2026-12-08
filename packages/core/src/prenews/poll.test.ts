import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { loadConfig } from '../config.ts';
import { FixtureMissingError, fixturesRoot, listFixtureIds } from '../fixtures.ts';
import {
  coingeckoSource,
  createCoingeckoSource,
  liveTransport,
  type Request,
  type Transport,
} from '../sources/coingecko/index.ts';
import { tradesSchema } from '../sources/coingecko/schemas.ts';
import { type BufferState, emptyBuffer, readBuffer, writeBuffer } from './buffer-file.ts';
import { pollOnce } from './poll.ts';
import { resolveScope } from './scope.ts';
import { SEC, T, trade } from './testing.ts';
import { toTrades } from './trade.ts';

const demo = loadConfig({ PRENEWS_LARGE_TRADE_USD: '2500' });
const live = loadConfig({
  DEMO_MODE: 'false',
  COINGECKO_API_KEY: 'key-that-must-not-leak',
  LLM_API_KEY: 'x',
  LLM_MODEL: 'x',
  PRENEWS_LARGE_TRADE_USD: '2500',
  PRENEWS_INDEX_LAG_SEC: '30',
});
const POOL = '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9';
const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const route = `/onchain/networks/solana/pools/${POOL}/trades`;

const dirs: string[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** A transport that answers with `respond` and runs the answer through the route's schema, as a live call does. */
const transportOf =
  (respond: (request: Request<z.ZodType>) => unknown): Transport =>
  async (request) =>
    request.schema.parse(await respond(request));

function raw(t: ReturnType<typeof trade>, extra: Record<string, unknown> = {}) {
  return {
    attributes: {
      block_timestamp: new Date(t.at).toISOString(),
      tx_hash: t.txHash,
      kind: t.kind,
      from_token_address: 'a',
      to_token_address: 'b',
      from_token_amount: '1',
      to_token_amount: '2',
      volume_in_usd: String(t.usd),
      tx_from_address: t.wallet,
      is_anomalous: t.anomalous,
      ...extra,
    },
  };
}

describe('trades response', () => {
  it('reads the wallet and the anomaly flag, and keeps parsing a recorded response without them', () => {
    const t = trade(10, { wallet: 'WalletA', usd: 12.5, anomalous: true });
    const [parsed] = toTrades(tradesSchema.parse({ data: [raw(t)] }));
    expect(parsed).toEqual({ ...t, id: `${t.txHash}:buy:1:2` });

    const { tx_from_address: _a, is_anomalous: _b, ...bare } = raw(t).attributes;
    const [noWallet] = toTrades(tradesSchema.parse({ data: [{ attributes: bare }] }));
    expect(noWallet).toMatchObject({ wallet: null, anomalous: false });
  });

  it('rejects a trade with a kind other than buy or sell, or a time that does not parse', () => {
    expect(() => tradesSchema.parse({ data: [raw(trade(1), { kind: 'swap' })] })).toThrow();
    expect(() =>
      tradesSchema.parse({ data: [raw(trade(1), { block_timestamp: 'yesterday' })] }),
    ).toThrow();
  });

  it('gives two swaps of one transaction two ids', () => {
    const t = trade(10);
    const parsed = toTrades(
      tradesSchema.parse({ data: [raw(t), raw(t, { from_token_amount: '5' })] }),
    );
    expect(new Set(parsed.map((p) => p.id)).size).toBe(2);
  });
});

describe('trades calls', () => {
  it('the large call asks only for trades above the threshold and has its own recorded file', async () => {
    const seen: { path: string; query: unknown; fixture: string }[] = [];
    const source = createCoingeckoSource(
      demo,
      transportOf((request) => {
        seen.push({ path: request.path, query: request.query, fixture: request.fixture });
        return { data: [] };
      }),
    );
    const result = await source.largeTrades(POOL, demo.prenews.largeTradeUsd);
    expect(seen[0]).toEqual({
      path: route,
      query: { trade_volume_in_usd_greater_than: 2500 },
      fixture: `trades/${POOL}.large.json`,
    });
    expect(result.endpoint).toContain('trade_volume_in_usd_greater_than=2500');
  });

  it('a fresh call skips the response cache that an earlier call filled', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [] })));
    vi.stubGlobal('fetch', fetchMock);
    const source = createCoingeckoSource(live, liveTransport(live));
    await source.trades(POOL);
    await source.trades(POOL);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await source.trades(POOL, { fresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('pollOnce', () => {
  function fakeSource(
    pages: Record<string, ReturnType<typeof raw>[]>,
    config = live,
    fail = false,
  ) {
    const calls: unknown[] = [];
    const source = createCoingeckoSource(
      config,
      transportOf((request) => {
        calls.push(request.fresh);
        if (fail) throw new Error('boom: secret-url-part');
        if (request.fixture.endsWith('.large.json')) throw new FixtureMissingError('none');
        return { data: pages[request.path] ?? [] };
      }),
    );
    return { source, calls };
  }
  const warnings: string[] = [];
  const depsOf = (
    source: ReturnType<typeof fakeSource>['source'],
    nowSec: number,
    config = live,
  ) => ({
    source,
    config,
    warn: (message: string) => warnings.push(message),
    now: () => T + nowSec * SEC,
  });
  const scope = [{ pool: POOL, mint: MINT }];
  const poll = (state: BufferState, pages: Parameters<typeof fakeSource>[0], nowSec: number) =>
    pollOnce(state, scope, depsOf(fakeSource(pages).source, nowSec));

  it('keeps each trade once across polls, and skips a large-trades file nobody recorded without a warning', async () => {
    warnings.length = 0;
    const [a, b, c] = [trade(300), trade(200), trade(-100)] as const;
    const first = await poll(emptyBuffer(), { [route]: [raw(a), raw(b)] }, 0);
    const second = await poll(first, { [route]: [raw(c), raw(b)] }, 300);
    expect(second.pools[POOL]?.all?.trades.map((t) => t.txHash)).toEqual([
      a.txHash,
      b.txHash,
      c.txHash,
    ]);
    expect(second.pools[POOL]?.large).toBeUndefined();
    expect(second.pools[POOL]?.mint).toBe(MINT);
    expect(warnings).toEqual([]);
  });

  it('keeps every swap of a transaction, and does not change the count between polls', async () => {
    const t = trade(100);
    const page = [raw(t), raw(t, { from_token_amount: '5', volume_in_usd: '9' })];
    const first = await poll(emptyBuffer(), { [route]: page }, 0);
    const second = await poll(first, { [route]: page }, 300);
    expect(first.pools[POOL]?.all?.trades).toHaveLength(2);
    expect(second.pools[POOL]?.all?.trades).toHaveLength(2);
  });

  it('reads past the response cache, and covers up to the call time less the index lag', async () => {
    const { source, calls } = fakeSource({ [route]: [raw(trade(10))] });
    const state = await pollOnce(emptyBuffer(), scope, depsOf(source, 0));
    expect(calls).toEqual([true, true]);
    expect(state.pools[POOL]?.all?.to).toBe(T - live.prenews.indexLagSec * SEC);
  });

  it('in demo mode a recording covers no range, so no window counts as covered', async () => {
    const t = trade(10);
    const { source } = fakeSource({ [route]: [raw(t)] }, demo);
    const state = await pollOnce(emptyBuffer(), scope, depsOf(source, 0, demo));
    const series = state.pools[POOL]?.all;
    expect(series).toMatchObject({ from: t.at, to: t.at });
  });

  it('keeps the old series when a call fails, warns with the error name only, and the next poll closes the gap', async () => {
    warnings.length = 0;
    const old = trade(100);
    const first = await poll(emptyBuffer(), { [route]: [raw(old)] }, 0);
    const failing = fakeSource({}, live, true);
    const second = await pollOnce(first, scope, depsOf(failing.source, 300));
    expect(second.pools[POOL]?.all).toEqual(first.pools[POOL]?.all);
    expect(warnings.join()).toContain('trades failed (Error)');
    expect(warnings.join()).not.toContain('secret-url-part');

    const fresh = trade(-250);
    const third = await poll(second, { [route]: [raw(fresh)] }, 600);
    const { indexLagSec, bufferSpanSec } = live.prenews;
    expect(third.pools[POOL]?.all?.from).toBe(T + (600 - indexLagSec - bufferSpanSec) * SEC);
    expect(third.pools[POOL]?.all?.trades.map((t) => t.txHash)).toEqual([old.txHash, fresh.txHash]);
  });

  it('keeps a pool that left the scope until its data is older than the span', async () => {
    const first = await poll(emptyBuffer(), { [route]: [raw(trade(10))] }, 0);
    const soon = await pollOnce(first, [], depsOf(fakeSource({}).source, 300));
    expect(Object.keys(soon.pools)).toEqual([POOL]);
    const later = await pollOnce(
      first,
      [],
      depsOf(fakeSource({}).source, live.prenews.bufferSpanSec + 60),
    );
    expect(later.pools).toEqual({});
  });
});

describe('buffer file', () => {
  async function tempPath() {
    const dir = await mkdtemp(join(tmpdir(), 'movers-buffer-'));
    dirs.push(dir);
    return join(dir, 'buffer.json');
  }
  const series = { trades: [], from: 1, to: 2, endpoint: '/x' };

  it('survives a write and a read', async () => {
    const path = await tempPath();
    const state: BufferState = { pools: { a: { mint: 'm', all: series } } };
    await writeBuffer(path, state);
    expect(await readBuffer(path, () => undefined)).toEqual(state);
  });

  it('reads a missing file as empty without a warning', async () => {
    const warn = vi.fn();
    expect(await readBuffer(await tempPath(), warn)).toEqual(emptyBuffer());
    expect(warn).not.toHaveBeenCalled();
  });

  it('drops only the pool record that is invalid, and warns once', async () => {
    const path = await tempPath();
    const invalid = { pools: { good: { mint: 'm', all: series }, bad: { mint: 1 }, worse: 5 } };
    await writeFile(path, JSON.stringify(invalid));
    const warn = vi.fn();
    const state = await readBuffer(path, warn);
    expect(Object.keys(state.pools)).toEqual(['good']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('2 pool record(s)'));
  });

  it('starts empty with one warning when the file is not JSON', async () => {
    const path = await tempPath();
    await writeFile(path, '{not json');
    const warn = vi.fn();
    expect(await readBuffer(path, warn)).toEqual(emptyBuffer());
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('resolveScope', () => {
  it('takes the top base-token pools of a followed token, then the trending pools, once each and capped', async () => {
    const config = loadConfig({ PRENEWS_POOLS_PER_TOKEN: '1', PRENEWS_MAX_POOLS: '3' });
    const source = coingeckoSource(config);
    const [mint] = await listFixtureIds(`${fixturesRoot(config)}/coingecko`, 'token_pools');
    if (!mint) throw new Error('no token_pools fixture');
    const scope = await resolveScope(source, config, [mint], () => undefined);
    expect(scope).toHaveLength(3);
    expect(scope[0]?.mint).toBe(mint);
    expect(new Set(scope.map((ref) => ref.pool)).size).toBe(3);
    const trending = await source.trendingPools('1h');
    const trendingPools = new Set(trending.data.data.map((pool) => pool.attributes.address));
    expect(scope.slice(1).every((ref) => trendingPools.has(ref.pool))).toBe(true);
  });

  it('warns and goes on when a lookup fails', async () => {
    const warnings: string[] = [];
    const source = createCoingeckoSource(
      demo,
      transportOf(() => {
        throw new Error('down');
      }),
    );
    expect(await resolveScope(source, demo, [MINT], (m) => warnings.push(m))).toEqual([]);
    expect(warnings).toHaveLength(2);
  });
});
