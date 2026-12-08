import { describe, expect, it } from 'vitest';
import type { Pool } from '../evidence/coingecko-items.ts';
import { fixtureMoves, sources } from '../evidence/testing.ts';
import type { Series } from '../prenews/series.ts';
import type { Trade } from '../prenews/trade.ts';
import { largeFlow, newPool } from './causes.ts';

const HOUR = 3_600_000;
const DETECTED = Date.parse('2026-12-08T12:00:00.000Z');
const MAX_AGE = 24 * HOUR;

const [first] = await fixtureMoves();
if (!first) throw new Error('no fixture token');
const mint = first.token.mint;
const { data } = await sources.coingecko.tokenPools(mint);
const base = data.data.find((pool) => pool.relationships.base_token.data.id.endsWith(`_${mint}`));
if (!base) throw new Error('no base pool in the fixture');

function pool(address: string, createdAt: string | null, reserve: number): Pool {
  return {
    ...base,
    attributes: {
      ...(base as Pool).attributes,
      address,
      pool_created_at: createdAt,
      reserve_in_usd: reserve,
    },
  } as Pool;
}
const createdAgo = (ms: number) => new Date(DETECTED - ms).toISOString();

describe('newPool', () => {
  it('takes a pool created exactly at the age limit', () => {
    const found = newPool([pool('a', createdAgo(MAX_AGE), 1)], mint, DETECTED, MAX_AGE);
    expect(found?.attributes.address).toBe('a');
  });

  it('leaves out a pool one millisecond older than the limit', () => {
    expect(
      newPool([pool('a', createdAgo(MAX_AGE + 1), 1)], mint, DETECTED, MAX_AGE),
    ).toBeUndefined();
  });

  it('leaves out a pool created after the move was detected', () => {
    expect(newPool([pool('a', createdAgo(-1), 1)], mint, DETECTED, MAX_AGE)).toBeUndefined();
  });

  it('leaves out a pool with no creation time', () => {
    expect(newPool([pool('a', null, 1)], mint, DETECTED, MAX_AGE)).toBeUndefined();
  });

  it('takes the most liquid of the young pools', () => {
    const pools = [pool('small', createdAgo(HOUR), 10), pool('big', createdAgo(2 * HOUR), 99)];
    expect(newPool(pools, mint, DETECTED, MAX_AGE)?.attributes.address).toBe('big');
  });
});

function trade(at: number, kind: Trade['kind'], usd: number, anomalous = false): Trade {
  return { id: `${at}:${kind}`, txHash: `tx${at}`, at, kind, usd, wallet: null, anomalous };
}
const series = (trades: Trade[], from: number, to: number): Series => ({
  trades,
  from,
  to,
  endpoint: '/x',
});
const START = DETECTED - HOUR;

describe('largeFlow', () => {
  const trades = [
    trade(START, 'buy', 2000),
    trade(START + 1000, 'buy', 3000),
    trade(START + 2000, 'sell', 1500),
    trade(DETECTED, 'buy', 9999),
  ];

  it('counts the start of the window and leaves out its end', () => {
    const flow = largeFlow(series(trades, START, DETECTED), START, DETECTED, 1, true);
    expect(flow).toMatchObject({
      count: 3,
      buyCount: 2,
      sellCount: 1,
      buyUsd: 5000,
      sellUsd: 1500,
    });
    expect(flow?.firstTradeAt).toBe(START);
    expect(flow?.lastTradeAt).toBe(START + 2000);
  });

  it('finds the first and the last trade whatever the order of the series', () => {
    const newestFirst = [...trades].reverse();
    const flow = largeFlow(series(newestFirst, START, DETECTED), START, DETECTED, 1, true);
    expect(flow?.firstTradeAt).toBe(START);
    expect(flow?.lastTradeAt).toBe(START + 2000);
  });

  it('is no cause below the minimum count', () => {
    expect(largeFlow(series(trades, START, DETECTED), START, DETECTED, 4, true)).toBeUndefined();
  });

  it('drops anomalous trades', () => {
    const list = [trade(START, 'buy', 2000, true), trade(START + 1, 'buy', 100)];
    expect(largeFlow(series(list, START, DETECTED), START, DETECTED, 2, true)).toBeUndefined();
  });

  it('never claims the window is covered when the range is not proven', () => {
    expect(
      largeFlow(series(trades, START, DETECTED), START, DETECTED, 1, false)?.coversWindow,
    ).toBe(false);
  });

  it('says whether the data reaches both ends of the window', () => {
    expect(largeFlow(series(trades, START, DETECTED), START, DETECTED, 1, true)?.coversWindow).toBe(
      true,
    );
    expect(
      largeFlow(series(trades, START + 1, DETECTED), START, DETECTED, 1, true)?.coversWindow,
    ).toBe(false);
    expect(
      largeFlow(series(trades, START, DETECTED - 1), START, DETECTED, 1, true)?.coversWindow,
    ).toBe(false);
  });
});
