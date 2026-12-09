import { describe, expect, it } from 'vitest';
import type { Evidence } from '../model.ts';
import { NOTE_FORMATS } from '../store/format.ts';
import type { WhoKnewNote } from './model.ts';
import { repeatEarlyBuyers } from './repeat.ts';
import { repeatMarkdown } from './repeat-text.ts';

/** What a reader must never be told: nothing here accuses a wallet. */
const ACCUSATION =
  /insider|front.?run|illegal|fraud|cheat|scam|leak|tipped|manipulat|guilty|inside information|knew about/i;

interface Buy {
  wallet: string;
  usd: number;
  tx?: string;
  /** The USD of its largest transaction; defaults to `usd`. */
  txUsd?: number;
  /** The wallet that received the token in that transaction, when the note read it. */
  receiver?: string;
}

interface Spec {
  newsId: number;
  symbol: string;
  /** Pools of the token: each with its buyers and whether its data holds the window. */
  pools: { buyers: Buy[]; covered: boolean; series?: 'all' | 'large' }[];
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
    series: pool.series ?? ('all' as const),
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
      txUsd: add('trades', buyer.txUsd ?? buyer.usd, 'usd', 'https://pool.test'),
      ...(buyer.receiver && {
        receiver: add(
          'trades',
          buyer.receiver,
          'address',
          `https://explorer.test/account/${buyer.receiver}`,
        ),
      }),
    })),
  }));
  const note: WhoKnewNote = {
    id: `${newsId}-${symbol}`,
    news: { id: newsId, title: `News ${newsId}`, url: 'https://news.test/a', publishedAt },
    token: { symbol, mint: `Mint${symbol}` },
    draft: { headline: '{e1}', sentences: [{ text: '{e1}', evidence: ['e1'] }] },
    summary,
    evidence,
    format: NOTE_FORMATS.whoknew,
    createdAt: publishedAt,
    demo: false,
  };
  return note;
}

const covered = (...buyers: Buy[]) => ({ buyers, covered: true });
const partial = (...buyers: Buy[]) => ({ buyers, covered: false });
const large = (...buyers: Buy[]) => ({ buyers, covered: false, series: 'large' as const });
const read = (notes: WhoKnewNote[], maxWindows = 20, minBuyUsd = 0) =>
  repeatEarlyBuyers(notes, { maxWindows, minBuyUsd });
const later = '2026-12-08T13:00:00.000Z';

/** The second news item of a wallet that bought before two: covered, a $5 buy. */
const laterNote = () =>
  noteOf({
    newsId: 2,
    symbol: 'AAA',
    publishedAt: later,
    pools: [covered({ wallet: 'W', usd: 5 })],
  });

describe('repeatEarlyBuyers: signer and receiver', () => {
  const relay = { wallet: 'Relay', usd: 900, txUsd: 400, receiver: 'RealOwner' };
  const notes = [
    noteOf({ newsId: 1, symbol: 'AAA', pools: [covered(relay)] }),
    noteOf({
      newsId: 2,
      symbol: 'AAA',
      publishedAt: later,
      pools: [covered({ wallet: 'Relay', usd: 700, txUsd: 300, receiver: 'RealOwner' })],
    }),
  ];

  it('keys on the wallet that received the token, and counts only the transaction that credited it', () => {
    const { buyers } = read(notes);
    expect(buyers.map((b) => b.wallet)).toEqual(['RealOwner']);
    expect(buyers[0]?.totalUsd).toBe(700);
    expect(buyers[0]?.events.every((event) => !event.signerOnly)).toBe(true);
  });

  it('keys on the signer, and marks it, where the note did not read the receiver', () => {
    const { buyers } = read([
      noteOf({ newsId: 1, symbol: 'AAA', pools: [covered({ wallet: 'Relay', usd: 900 })] }),
      noteOf({
        newsId: 2,
        symbol: 'AAA',
        publishedAt: later,
        pools: [covered({ wallet: 'Relay', usd: 700 })],
      }),
    ]);
    expect(buyers.map((b) => b.wallet)).toEqual(['Relay']);
    expect(buyers[0]?.events.every((event) => event.signerOnly)).toBe(true);
    expect(
      repeatMarkdown({ ...read(notes), buyers }, { coingeckoUrl: 'https://cg.test' }),
    ).toContain('signer of the transaction');
  });

  it('does not rank a wallet that never bought the minimum', () => {
    const dust = [
      noteOf({ newsId: 1, symbol: 'AAA', pools: [covered({ wallet: 'Dust', usd: 0.4 })] }),
      noteOf({
        newsId: 2,
        symbol: 'AAA',
        publishedAt: later,
        pools: [covered({ wallet: 'Dust', usd: 0.3 })],
      }),
    ];
    expect(read(dust).buyers).toHaveLength(1);
    expect(read(dust, 20, 100).buyers).toEqual([]);
  });
});

describe('repeatEarlyBuyers', () => {
  it('lists a wallet only when it is a largest buyer before two news items', () => {
    const { buyers, notesRead } = read([
      noteOf({
        newsId: 1,
        symbol: 'AAA',
        pools: [covered({ wallet: 'Once', usd: 50 }, { wallet: 'Twice', usd: 10 })],
      }),
      noteOf({
        newsId: 2,
        symbol: 'AAA',
        publishedAt: later,
        pools: [covered({ wallet: 'Twice', usd: 30 })],
      }),
    ]);
    expect(buyers.map((b) => b.wallet)).toEqual(['Twice']);
    expect(buyers[0]?.totalUsd).toBe(40);
    expect(buyers[0]?.events.map((e) => e.newsId)).toEqual([2, 1]);
    expect(notesRead).toBe(2);
  });

  it('counts news items, not events: two tokens of one item are one item, and rank below two items', () => {
    const sameNews = read([
      noteOf({ newsId: 1, symbol: 'AAA', pools: [covered({ wallet: 'W', usd: 5 })] }),
      noteOf({ newsId: 1, symbol: 'BBB', pools: [covered({ wallet: 'W', usd: 6 })] }),
    ]);
    expect(sameNews.buyers).toEqual([]);

    const { buyers } = read([
      noteOf({
        newsId: 1,
        symbol: 'AAA',
        pools: [covered({ wallet: 'ThreeEvents', usd: 900 }, { wallet: 'TwoItems', usd: 1 })],
      }),
      noteOf({ newsId: 1, symbol: 'BBB', pools: [covered({ wallet: 'ThreeEvents', usd: 900 })] }),
      noteOf({
        newsId: 2,
        symbol: 'AAA',
        publishedAt: later,
        pools: [covered({ wallet: 'ThreeEvents', usd: 900 }, { wallet: 'TwoItems', usd: 1 })],
      }),
      noteOf({
        newsId: 3,
        symbol: 'AAA',
        publishedAt: '2026-12-08T14:00:00.000Z',
        pools: [covered({ wallet: 'TwoItems', usd: 1 })],
      }),
    ]);
    expect(buyers.map((b) => [b.wallet, b.newsCount, b.events.length])).toEqual([
      ['TwoItems', 3, 3],
      ['ThreeEvents', 2, 3],
    ]);
  });

  it('ranks by news items, then by USD, then by wallet', () => {
    const items = (wallet: string, usd: number) => [
      noteOf({ newsId: 1, symbol: 'AAA', pools: [covered({ wallet, usd })] }),
      noteOf({ newsId: 2, symbol: 'AAA', publishedAt: later, pools: [covered({ wallet, usd })] }),
    ];
    const merged = [...items('B', 5), ...items('A', 5), ...items('Rich', 50)];
    const unique = new Map(merged.map((n) => [n.news.id, n]));
    const notes = [...unique.values()].map((n) =>
      noteOf({
        newsId: n.news.id,
        symbol: 'AAA',
        publishedAt: n.news.publishedAt,
        pools: [
          covered({ wallet: 'B', usd: 5 }, { wallet: 'A', usd: 5 }, { wallet: 'Rich', usd: 50 }),
        ],
      }),
    );
    expect(read(notes).buyers.map((b) => b.wallet)).toEqual(['Rich', 'A', 'B']);
  });

  it('counts a wallet across two tokens of two news items', () => {
    const { buyers } = read([
      noteOf({ newsId: 1, symbol: 'AAA', pools: [covered({ wallet: 'W', usd: 5 })] }),
      noteOf({
        newsId: 2,
        symbol: 'BBB',
        publishedAt: later,
        pools: [covered({ wallet: 'W', usd: 6 })],
      }),
    ]);
    expect(buyers[0]?.events.map((e) => e.symbol).sort()).toEqual(['AAA', 'BBB']);
  });

  it('adds the pools of one token into one event, picks the largest transaction by its own USD, and names the sources', () => {
    const { buyers } = read([
      noteOf({
        newsId: 1,
        symbol: 'AAA',
        pools: [
          covered({ wallet: 'W', usd: 5, tx: 'small', txUsd: 5 }),
          covered({ wallet: 'W', usd: 20, tx: 'spread', txUsd: 4 }),
        ],
      }),
      noteOf({
        newsId: 2,
        symbol: 'AAA',
        publishedAt: later,
        pools: [covered({ wallet: 'W', usd: 1 })],
      }),
    ]);
    const first = buyers[0]?.events.find((e) => e.newsId === 1);
    expect(first).toMatchObject({ usd: 25, tx: 'small', txUsd: 5, largeTradesOnly: false });
    expect(first?.usdSources.length).toBeGreaterThan(0);
  });

  it('carries partial coverage per event, and a window with an uncovered empty pool is not covered', () => {
    const { buyers, windows } = read([
      noteOf({
        newsId: 1,
        symbol: 'AAA',
        pools: [covered({ wallet: 'W', usd: 5 }), partial()],
      }),
      laterNote(),
    ]);
    expect(buyers[0]?.events.map((e) => [e.newsId, e.covered])).toEqual([
      [2, true],
      [1, true],
    ]);
    expect(windows.map((w) => [w.newsId, w.covered])).toEqual([
      [2, true],
      [1, false],
    ]);
  });

  it('marks an event whose pool is described by large trades only as a lower bound', () => {
    const { buyers } = read([
      noteOf({ newsId: 1, symbol: 'AAA', pools: [large({ wallet: 'W', usd: 5 })] }),
      laterNote(),
    ]);
    expect(buyers[0]?.events.map((e) => [e.newsId, e.largeTradesOnly])).toEqual([
      [2, false],
      [1, true],
    ]);
  });

  it('caps the windows and says how many are left out; leaves out notes without a summary or a transaction amount', () => {
    const old = { ...noteOf({ newsId: 9, symbol: 'AAA', pools: [] }), summary: undefined };
    const report = read(
      [
        noteOf({ newsId: 1, symbol: 'AAA', pools: [covered({ wallet: 'W', usd: 1 })] }),
        noteOf({
          newsId: 2,
          symbol: 'AAA',
          publishedAt: later,
          pools: [covered({ wallet: 'W', usd: 1 })],
        }),
        old,
      ],
      1,
    );
    expect(report.windows.map((w) => w.newsId)).toEqual([2]);
    expect([report.windowsOmitted, report.notesRead]).toEqual([1, 2]);
  });
});

describe('repeatMarkdown', () => {
  const options = { coingeckoUrl: 'https://www.coingecko.com/en/api/' };
  const notes = [
    noteOf({ newsId: 1, symbol: 'AAA', pools: [large({ wallet: 'Wallet1111111111', usd: 5 })] }),
    noteOf({
      newsId: 2,
      symbol: 'AAA',
      publishedAt: later,
      pools: [covered({ wallet: 'Wallet1111111111', usd: 5 })],
    }),
  ];

  it.each([
    ['a repeat wallet', read(notes)],
    ['no repeat wallet', read(notes.slice(0, 1))],
  ])(
    'states the windows and the limits, links its figures and never accuses: %s',
    (name, report) => {
      const text = repeatMarkdown(report, options);
      expect(text).not.toMatch(ACCUSATION);
      expect(text).toContain('does not show who owns a wallet or why it bought');
      expect(text).toContain('returns only recent trades');
      expect(text).toContain('the trade data does not hold the whole window');
      expect(text).toContain('Powered by CoinGecko API');
      if (name === 'a repeat wallet') {
        expect(text).toContain('](https://explorer.test/account/Wallet1111111111)');
        expect(text).toContain('](https://explorer.test/tx)');
        expect(text).toContain('](https://pool.test)');
        expect(text).toContain('before 2 news items');
        expect(text).toContain('large trades only: the figure is a lower bound');
        expect(text).toContain('sum of the figures in the linked Who knew note');
      } else {
        expect(text).toContain('No wallet is among the largest buyers');
      }
    },
  );
});
