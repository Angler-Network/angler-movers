import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { loadConfig } from '../config.ts';
import { FixtureMissingError, fixturesRoot, listFixtureIds } from '../fixtures.ts';
import {
  coingeckoSource,
  createCoingeckoSource,
  type Request,
  type Transport,
} from '../sources/coingecko/index.ts';
import { tradesSchema } from '../sources/coingecko/schemas.ts';
import { emptyBuffer, readBuffer, writeBuffer } from './buffer-file.ts';
import { pollOnce } from './poll.ts';
import { resolveScope } from './scope.ts';
import { SEC, T, trade } from './testing.ts';
import { toTrades } from './trade.ts';

const config = loadConfig({ PRENEWS_LARGE_TRADE_USD: '2500' });
const POOL = '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9';
const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

const dirs: string[] = [];
afterEach(async () => {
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
    const parsed = tradesSchema.parse({ data: [raw(t)] });
    expect(toTrades(parsed)).toEqual([t]);

    const old = raw(t);
    const { tx_from_address: _a, is_anomalous: _b, ...bare } = old.attributes;
    const [noWallet] = toTrades(tradesSchema.parse({ data: [{ attributes: bare }] }));
    expect(noWallet).toMatchObject({ wallet: null, anomalous: false });
  });

  it('rejects a trade with a kind other than buy or sell', () => {
    expect(() => tradesSchema.parse({ data: [raw(trade(1), { kind: 'swap' })] })).toThrow();
  });
});

describe('large trades call', () => {
  it('asks only for trades above the threshold and has its own recorded file', async () => {
    const seen: { path: string; query: unknown; fixture: string }[] = [];
    const source = createCoingeckoSource(
      config,
      transportOf((request) => {
        seen.push({ path: request.path, query: request.query, fixture: request.fixture });
        return { data: [] };
      }),
    );
    const result = await source.largeTrades(POOL, config.prenews.largeTradeUsd);
    expect(seen[0]).toEqual({
      path: `/onchain/networks/solana/pools/${POOL}/trades`,
      query: { trade_volume_in_usd_greater_than: 2500 },
      fixture: `trades/${POOL}.large.json`,
    });
    expect(result.endpoint).toContain('trade_volume_in_usd_greater_than=2500');
  });
});

describe('pollOnce', () => {
  function fakeSource(pages: Record<string, ReturnType<typeof raw>[]>, fail = false) {
    return createCoingeckoSource(
      config,
      transportOf((request) => {
        if (fail) throw new Error('boom: secret-url-part');
        if (request.fixture.endsWith('.large.json')) throw new FixtureMissingError('none');
        return { data: pages[request.path] ?? [] };
      }),
    );
  }
  const route = `/onchain/networks/solana/pools/${POOL}/trades`;
  const warnings: string[] = [];
  const deps = (source: ReturnType<typeof fakeSource>, nowSec: number) => ({
    source,
    config,
    warn: (message: string) => warnings.push(message),
    now: () => T + nowSec * SEC,
  });

  it('keeps each trade once across polls, and skips a large-trades file nobody recorded without a warning', async () => {
    warnings.length = 0;
    const a = trade(300);
    const b = trade(200);
    const scope = [{ pool: POOL, mint: MINT }];
    const first = await pollOnce(
      emptyBuffer(),
      scope,
      deps(fakeSource({ [route]: [raw(a), raw(b)] }), 0),
    );
    const c = trade(-100);
    const second = await pollOnce(
      first,
      scope,
      deps(fakeSource({ [route]: [raw(c), raw(b)] }), 300),
    );
    expect(second.pools[POOL]?.all?.trades.map((t) => t.txHash)).toEqual([
      a.txHash,
      b.txHash,
      c.txHash,
    ]);
    expect(second.pools[POOL]?.large).toBeUndefined();
    expect(second.pools[POOL]?.mint).toBe(MINT);
    expect(warnings).toEqual([]);
  });

  it('keeps the old series when a call fails, and warns with the error name only', async () => {
    warnings.length = 0;
    const scope = [{ pool: POOL, mint: MINT }];
    const first = await pollOnce(
      emptyBuffer(),
      scope,
      deps(fakeSource({ [route]: [raw(trade(100))] }), 0),
    );
    const second = await pollOnce(first, scope, deps(fakeSource({}, true), 300));
    expect(second.pools[POOL]?.all).toEqual(first.pools[POOL]?.all);
    expect(warnings.join()).toContain('trades failed (Error)');
    expect(warnings.join()).not.toContain('secret-url-part');
  });

  it('keeps a pool that left the scope until its data is older than the span', async () => {
    const first = await pollOnce(
      emptyBuffer(),
      [{ pool: POOL, mint: MINT }],
      deps(fakeSource({ [route]: [raw(trade(10))] }), 0),
    );
    const soon = await pollOnce(first, [], deps(fakeSource({}), 300));
    expect(Object.keys(soon.pools)).toEqual([POOL]);
    const later = await pollOnce(first, [], deps(fakeSource({}), config.prenews.bufferSpanSec + 1));
    expect(later.pools).toEqual({});
  });

  it('survives a write and a read of the buffer file, and reads a damaged file as empty', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'movers-buffer-'));
    dirs.push(dir);
    const path = join(dir, 'buffer.json');
    const state = await pollOnce(
      emptyBuffer(),
      [{ pool: POOL, mint: MINT }],
      deps(fakeSource({ [route]: [raw(trade(10))] }), 0),
    );
    await writeBuffer(path, state);
    expect(await readBuffer(path)).toEqual(state);
    await writeBuffer(join(dir, 'bad.json'), { pools: { x: { mint: 1 } } } as never);
    expect(await readBuffer(join(dir, 'bad.json'))).toEqual(emptyBuffer());
    expect(await readBuffer(join(dir, 'missing.json'))).toEqual(emptyBuffer());
  });
});

describe('resolveScope', () => {
  it('takes the top base-token pools of a followed token, then the trending pools, once each and capped', async () => {
    const demo = loadConfig({ PRENEWS_POOLS_PER_TOKEN: '1', PRENEWS_MAX_POOLS: '3' });
    const source = coingeckoSource(demo);
    const [mint] = await listFixtureIds(`${fixturesRoot(demo)}/coingecko`, 'token_pools');
    if (!mint) throw new Error('no token_pools fixture');
    const scope = await resolveScope(source, demo, [mint], () => undefined);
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
      config,
      transportOf(() => {
        throw new Error('down');
      }),
    );
    expect(await resolveScope(source, config, [MINT], (m) => warnings.push(m))).toEqual([]);
    expect(warnings).toHaveLength(2);
  });
});
