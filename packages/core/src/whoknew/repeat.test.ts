import { describe, expect, it } from 'vitest';
import type { Evidence } from '../model.ts';
import type { WhoKnewNote } from './model.ts';
import { repeatEarlyBuyers } from './repeat.ts';
import { repeatMarkdown } from './repeat-text.ts';

/** What a reader must never be told: nothing here accuses a wallet. */
const ACCUSATION = /insider|front.?run|illegal|fraud|cheat|scam|leak|tipped|manipulat|guilty|knew/i;

interface Buy {
  wallet: string;
  usd: number;
  tx?: string;
}

interface Spec {
  newsId: number;
  symbol: string;
  /** Pools of the token: each with its buyers and whether its data holds the window. */
  pools: { buyers: Buy[]; covered: boolean }[];
  publishedAt?: string;
}

/** A Who knew note with the evidence its summary points to. */
function noteOf({ newsId, symbol, pools, publishedAt = '2026-12-08T12:00:00.000Z' }: Spec) {
  const evidence: Evidence[] = [];
  const add = (
    kind: Evidence['kind'],
    value: string | number,
    unit: Evidence['unit'],
    url: string,
  ) => {
    const id = `e${evidence.length + 1}`;
    evidence.push({
      id,
      kind,
      label: kind,
      value,
      unit,
      source: { provider: 'coingecko', url, endpoint: '/x', fetchedAt: publishedAt },
    });
    return id;
  };
  const window = `${publishedAt} to ${publishedAt}`;
  const summary = pools.map((pool, index) => ({
    pool: add('trades', `Pool${index}`, 'address', `https://pool.test/${index}`),
    series: 'all' as const,
    empty: false,
    window: add('trades', window, 'period', 'https://pool.test'),
    covered: add('trades', pool.covered ? 'yes' : 'no', 'text', 'https://pool.test'),
    buyers: pool.buyers.map((buyer) => ({
      wallet: add(
        'trades',
        buyer.wallet,
        'address',
        `https://explorer.test/account/${buyer.wallet}`,
      ),
      usd: add('trades', buyer.usd, 'usd', 'https://pool.test'),
      tx: add(
        'trades',
        buyer.tx ?? `tx-${buyer.wallet}-${newsId}`,
        'address',
        'https://explorer.test/tx',
      ),
    })),
  }));
  const note: WhoKnewNote = {
    id: `${newsId}-${symbol}`,
    news: { id: newsId, title: `News ${newsId}`, url: 'https://news.test/a', publishedAt },
    token: { symbol, mint: `Mint${symbol}` },
    draft: { headline: '{e1}', sentences: [{ text: '{e1}', evidence: ['e1'] }] },
    summary,
    evidence,
    createdAt: publishedAt,
    demo: false,
  };
  return note;
}

const covered = (...buyers: Buy[]) => ({ buyers, covered: true });
const partial = (...buyers: Buy[]) => ({ buyers, covered: false });

describe('repeatEarlyBuyers', () => {
  it('lists a wallet only when it is a largest buyer before two news items', () => {
    const { buyers, windows } = repeatEarlyBuyers([
      noteOf({
        newsId: 1,
        symbol: 'AAA',
        pools: [covered({ wallet: 'Once', usd: 50 }, { wallet: 'Twice', usd: 10 })],
      }),
      noteOf({
        newsId: 2,
        symbol: 'AAA',
        publishedAt: '2026-12-08T13:00:00.000Z',
        pools: [covered({ wallet: 'Twice', usd: 30 })],
      }),
    ]);
    expect(buyers.map((b) => b.wallet)).toEqual(['Twice']);
    expect(buyers[0]?.totalUsd).toBe(40);
    expect(buyers[0]?.events.map((e) => e.newsId)).toEqual([2, 1]);
    expect(windows).toHaveLength(2);
  });

  it('counts a wallet across two tokens, but not two tokens of the same news item', () => {
    const across = repeatEarlyBuyers([
      noteOf({ newsId: 1, symbol: 'AAA', pools: [covered({ wallet: 'W', usd: 5 })] }),
      noteOf({ newsId: 2, symbol: 'BBB', pools: [covered({ wallet: 'W', usd: 6 })] }),
    ]);
    expect(across.buyers[0]?.events.map((e) => e.symbol).sort()).toEqual(['AAA', 'BBB']);

    const sameNews = repeatEarlyBuyers([
      noteOf({ newsId: 1, symbol: 'AAA', pools: [covered({ wallet: 'W', usd: 5 })] }),
      noteOf({ newsId: 1, symbol: 'BBB', pools: [covered({ wallet: 'W', usd: 6 })] }),
    ]);
    expect(sameNews.buyers).toEqual([]);
  });

  it('adds the pools of one token into one event and keeps the largest purchase', () => {
    const { buyers } = repeatEarlyBuyers([
      noteOf({
        newsId: 1,
        symbol: 'AAA',
        pools: [
          covered({ wallet: 'W', usd: 5, tx: 'small' }),
          covered({ wallet: 'W', usd: 20, tx: 'big' }),
        ],
      }),
      noteOf({ newsId: 2, symbol: 'AAA', pools: [covered({ wallet: 'W', usd: 1 })] }),
    ]);
    const first = buyers[0]?.events.find((e) => e.newsId === 1);
    expect(first).toMatchObject({ usd: 25, tx: 'big' });
  });

  it('carries partial coverage: an event is covered only when every pool of the wallet holds the window', () => {
    const { buyers, windows } = repeatEarlyBuyers([
      noteOf({
        newsId: 1,
        symbol: 'AAA',
        pools: [covered({ wallet: 'W', usd: 5 }), partial({ wallet: 'W', usd: 5 })],
      }),
      noteOf({
        newsId: 2,
        symbol: 'AAA',
        publishedAt: '2026-12-08T13:00:00.000Z',
        pools: [covered({ wallet: 'W', usd: 5 })],
      }),
    ]);
    expect(buyers[0]?.events.map((e) => [e.newsId, e.covered])).toEqual([
      [2, true],
      [1, false],
    ]);
    expect(windows.map((w) => [w.newsId, w.covered])).toEqual([
      [2, true],
      [1, false],
    ]);
  });

  it('leaves out a note built before notes had a summary', () => {
    const old = { ...noteOf({ newsId: 3, symbol: 'AAA', pools: [] }), summary: undefined };
    expect(repeatEarlyBuyers([old])).toEqual({ buyers: [], windows: [] });
  });
});

describe('repeatMarkdown', () => {
  const options = { coingeckoUrl: 'https://www.coingecko.com/en/api/' };
  const notes = [
    noteOf({ newsId: 1, symbol: 'AAA', pools: [partial({ wallet: 'Wallet1111111111', usd: 5 })] }),
    noteOf({ newsId: 2, symbol: 'AAA', pools: [covered({ wallet: 'Wallet1111111111', usd: 5 })] }),
  ];

  it.each([
    ['a repeat wallet', repeatEarlyBuyers(notes)],
    ['no repeat wallet', repeatEarlyBuyers(notes.slice(0, 1))],
  ])('states the windows and the limits and never accuses: %s', (_name, report) => {
    const text = repeatMarkdown(report, options);
    expect(text).not.toMatch(ACCUSATION);
    expect(text).toContain('does not show who owns a wallet or why it bought');
    expect(text).toContain('returns only recent trades');
    expect(text).toContain('the trade data does not hold the whole window');
    expect(text).toContain('Powered by CoinGecko API');
  });

  it('says plainly that no wallet repeats, and links each wallet and transaction otherwise', () => {
    expect(repeatMarkdown(repeatEarlyBuyers(notes.slice(0, 1)), options)).toContain(
      'No wallet is among the largest buyers before the publication of two news items',
    );
    const text = repeatMarkdown(repeatEarlyBuyers(notes), options);
    expect(text).toContain('](https://explorer.test/account/Wallet1111111111)');
    expect(text).toContain('](https://explorer.test/tx)');
  });
});
