import type { Evidence, Source } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { middleShortened, sourceChips } from './source-chip.ts';

const GT_API = 'https://gt.example/api/v2';
const POOL = 'A17Ssu23iAdcwLx5YkZ7QxpgdLptpcsegfL9dBZJPhx2';
const MINT = 'GM8EysYT8NRSsoULdeYShbRsUdhoUoiB9EN4eW3YETCH';
const POOL_PAGE = `https://terminal.example/solana/pools/${POOL}`;
const READ_AT = '2026-12-12T00:06:57.143Z';
// 7 Dec 2026, 04:50:14 to 05:20:14 UTC.
const FROM_SEC = 1796619014;
const TO_SEC = 1796620814;

let next = 0;
function item(
  source: Partial<Source> & Pick<Source, 'endpoint'>,
  label: string,
  value: string | number,
  unit: Evidence['unit'] = 'text',
): Evidence {
  next += 1;
  return {
    id: `e${next}`,
    kind: 'trades',
    label,
    value,
    unit,
    source: { provider: 'coingecko', url: POOL_PAGE, fetchedAt: READ_AT, ...source },
  };
}

const chipsOf = (evidence: Evidence[]) => sourceChips(evidence, { geckoTerminalApiUrl: GT_API });

describe('sourceChips', () => {
  it('states the candle range of an ohlcv pool read and links its exact public JSON query', () => {
    const endpoint = `/onchain/networks/solana/pools/${POOL}/ohlcv/minute?aggregate=1&limit=92&currency=usd&from=${FROM_SEC}&to=${TO_SEC}`;
    const [chip] = chipsOf([
      item({ endpoint }, 'Price at publication', 0.0123, 'usd'),
      item(
        { endpoint },
        'Candles used after publication',
        '2026-12-07T05:21:00.000Z to 2026-12-07T06:02:00.000Z',
        'period',
      ),
    ]);
    expect(chip).toMatchObject({
      provider: 'CoinGecko',
      endpoint,
      route: '/onchain/networks/solana/pools/A17S…Phx2/ohlcv/minute',
      href: `${GT_API}/networks/solana/pools/${POOL}/ohlcv/minute?aggregate=1&limit=92&currency=usd&from=${FROM_SEC}&to=${TO_SEC}`,
      page: POOL_PAGE,
      subject: { role: 'pool', address: POOL, short: 'A17S…Phx2' },
      window: { kind: 'candles', text: '7 Dec 2026, 05:21 to 06:02 UTC' },
      figures: 2,
    });
    expect(chip?.partial).toBeUndefined();
  });

  it('gives a trades range read with a cursor the range it asked for and links its page, as the public API refuses the route', () => {
    const endpoint = `/onchain/networks/solana/pools/${POOL}/trades/range?from=${FROM_SEC}&to=${TO_SEC}&per_page=300&cursor=abc123`;
    const [chip] = chipsOf([item({ endpoint }, 'Bought in the window', 1200, 'usd')]);
    expect(chip).toMatchObject({
      href: POOL_PAGE,
      subject: { role: 'pool', address: POOL },
      window: { kind: 'asked', text: '7 Dec 2026, 04:50 to 05:20 UTC' },
    });
    expect(chip?.page).toBeUndefined();
    expect(chip?.partial).toBeUndefined();
  });

  it('names the mint of a token route and the time of a point read', () => {
    const endpoint = `/onchain/networks/solana/tokens/${MINT}`;
    const [chip] = chipsOf([
      item({ endpoint, url: `https://terminal.example/solana/tokens/${MINT}` }, 'Price', 1, 'usd'),
    ]);
    expect(chip).toMatchObject({
      href: `${GT_API}/networks/solana/tokens/${MINT}`,
      subject: { role: 'token', address: MINT, short: 'GM8E…ETCH' },
      window: { kind: 'read', text: '12 Dec 2026, 00:06 UTC' },
    });
  });

  it('names the pool a figure of the token pool list is about, from its page', () => {
    const endpoint = `/onchain/networks/solana/tokens/${MINT}/pools?include=base_token`;
    const [chip] = chipsOf([item({ endpoint }, 'Pool', POOL, 'address')]);
    expect(chip).toMatchObject({
      href: `${GT_API}/networks/solana/tokens/${MINT}/pools?include=base_token`,
      subject: { role: 'pool', address: POOL },
    });
  });

  it('names a holder account read by the type the note gives the holder, a wallet otherwise', () => {
    const WALLET = 'A5X9nJ7oQGLUThaWaSakrhfxu3CKzhRytL8Xn659xqXT';
    const account = (address: string): Source => ({
      provider: 'solana',
      endpoint: 'solana:getMultipleAccounts',
      url: `https://explorer.example/account/${address}`,
      fetchedAt: READ_AT,
    });
    const holder = (source: Source, label: string, value: string): Evidence => ({
      ...item(source, label, value),
      kind: 'top_holders',
    });
    const pools = `/onchain/networks/solana/tokens/${MINT}/pools`;
    const chips = chipsOf([
      holder(account(POOL), 'Holder 1: address', POOL),
      holder(
        { ...account(POOL), provider: 'coingecko', endpoint: pools },
        'Holder 1: account type',
        'pool',
      ),
      holder(account(WALLET), 'Holder 2: address', WALLET),
      holder(account(WALLET), 'Holder 2: account type', 'wallet'),
    ]);
    expect(chips.map((chip) => [chip.endpoint, chip.subject?.role, chip.figures])).toEqual([
      ['solana:getMultipleAccounts', 'pool', 1],
      [pools, 'pool', 1],
      ['solana:getMultipleAccounts', 'wallet', 2],
    ]);
  });

  it('links an Angler article to its page, with the time it was published', () => {
    const url = 'https://news.example/newsflash/543666';
    const source = { provider: 'angler', url, endpoint: '/v1/news' } as const;
    const chips = chipsOf([
      item({ ...source, publishedAt: '2026-12-07T05:20:14Z' }, 'News title', 'A title'),
      item(
        { ...source, publishedAt: '2026-12-07T05:20:14Z' },
        'Time the news was published',
        '2026-12-07T05:20:14Z',
        'time',
      ),
    ]);
    expect(chips).toHaveLength(1);
    expect(chips[0]).toMatchObject({
      provider: 'Angler',
      route: '/v1/news',
      href: url,
      window: { kind: 'published', text: '7 Dec 2026, 05:20 UTC' },
      figures: 2,
    });
    expect(chips[0]?.subject).toBeUndefined();
  });

  it('marks a Who knew read cut by the page limit as partial, with the range it holds', () => {
    const endpoint = `/onchain/networks/solana/pools/${POOL}/trades/range?from=${FROM_SEC}&to=${TO_SEC}&per_page=300`;
    const [chip] = chipsOf([
      item(
        { endpoint },
        'Range the trade data is complete for (all trades of the pool)',
        '2026-12-07T05:11:02.000Z to 2026-12-07T05:20:14.000Z',
        'period',
      ),
      item({ endpoint }, 'Data covers the whole window (all trades of the pool)', 'no'),
    ]);
    expect(chip).toMatchObject({
      window: { kind: 'trades', text: '7 Dec 2026, 05:11 to 05:20 UTC' },
      partial: { reason: 'page limit' },
    });
  });

  it('marks a read whose data ends before the range asked for as cut by the index lag', () => {
    const endpoint = `/onchain/networks/solana/pools/${POOL}/trades/range?from=${FROM_SEC}&to=${TO_SEC}&per_page=300`;
    const [chip] = chipsOf([
      item(
        { endpoint },
        'Range the trade data is complete for (all trades of the pool)',
        '2026-12-07T04:50:14.000Z to 2026-12-07T05:12:00.000Z',
        'period',
      ),
      item({ endpoint }, 'Data covers the whole window (all trades of the pool)', 'no'),
    ]);
    expect(chip?.partial).toEqual({ reason: 'index lag' });
  });

  it('keeps two reads of one pool page apart, and drops a parameter that could hold a key', () => {
    const chips = chipsOf([
      item(
        { endpoint: `/onchain/networks/solana/pools/${POOL}?x_cg_pro_api_key=k` },
        'Liquidity',
        5,
        'usd',
      ),
      item({ endpoint: `/onchain/networks/solana/pools/${POOL}/trades` }, 'Trades', 3, 'count'),
    ]);
    expect(chips.map((chip) => chip.href)).toEqual([
      `${GT_API}/networks/solana/pools/${POOL}`,
      `${GT_API}/networks/solana/pools/${POOL}/trades`,
    ]);
  });
});

describe('middleShortened', () => {
  it('keeps both ends of a long text', () => {
    expect(middleShortened('abcdefghij', 7)).toBe('abc…hij');
    expect(middleShortened('short', 7)).toBe('short');
  });
});
