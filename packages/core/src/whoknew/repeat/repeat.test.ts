import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { Evidence } from '../../data-model.ts';
import { MAPPING_RULES_FORMAT, NOTE_FORMATS } from '../../store/format.ts';
import { stillMapped } from '../analysis/still-mapped.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import { createWhoKnew } from '../service.ts';
import { repeatEarlyBuyers } from './repeat.ts';
import { repeatMarkdown, repeatTerminal, soldText } from './repeat-text.ts';
import { alsoSharedText, sharedInNote, sharedText, totalText } from './shared-tx.ts';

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
  /** The note format it was stored under; defaults to the current one. */
  format?: number;
  /** The headline of the news; the note keeps the coin tag, its name and the quote that linked them. */
  title?: string;
  url?: string;
  coinName?: string;
  /** The words around the match when it stood in the summary; defaults to the title. */
  quote?: string;
  /** The window before publication, `<from> to <to>`; defaults to an empty one at the publication. */
  window?: string;
}

/** A Who knew note with the evidence its summary points to. */
function noteOf({
  newsId,
  symbol,
  pools,
  publishedAt = '2026-12-08T12:00:00.000Z',
  format = NOTE_FORMATS.whoknew,
  title = `News ${newsId}`,
  url = `https://news.test/${newsId}`,
  coinName,
  quote = title,
  window = `${publishedAt} to ${publishedAt}`,
}: Spec) {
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
  const why = coinName
    ? {
        tag: add('news', symbol, 'text', 'https://news.test/a'),
        coin: add('news', coinName, 'text', 'https://news.test/a'),
        match: add('news', quote, 'text', 'https://news.test/a'),
      }
    : undefined;
  const note: WhoKnewNote = {
    id: `${newsId}-${symbol}`,
    news: { id: newsId, title, url, publishedAt },
    token: { symbol, mint: `Mint${symbol}` },
    draft: { headline: '{e1}', sentences: [{ text: '{e1}', evidence: ['e1'] }] },
    summary,
    ...(why && { why }),
    evidence,
    format,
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

describe('repeatEarlyBuyers: one story is one event', () => {
  it('counts a wallet once for two items of one story about one token, by link or by title', () => {
    const first = noteOf({
      newsId: 1,
      symbol: 'AAA',
      title: 'What is AAA?',
      url: 'https://a.test/post',
      pools: [covered({ wallet: 'W', usd: 5 })],
    });
    const sameLink = noteOf({
      newsId: 2,
      symbol: 'AAA',
      title: 'TURTLE: What is AAA?',
      url: 'https://a.test/post?utm=x',
      publishedAt: later,
      pools: [covered({ wallet: 'W', usd: 5 })],
    });
    const sameTitle = noteOf({
      newsId: 3,
      symbol: 'AAA',
      title: 'WHAT is AAA',
      url: 'https://b.test/other',
      publishedAt: later,
      pools: [covered({ wallet: 'W', usd: 5 })],
    });
    expect(read([first, sameLink, sameTitle]).buyers).toEqual([]);
    const other = noteOf({
      newsId: 4,
      symbol: 'AAA',
      publishedAt: later,
      pools: [covered({ wallet: 'W', usd: 5 })],
    });
    expect(read([first, other]).buyers.map((b) => b.wallet)).toEqual(['W']);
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
      expect(text).toContain('trades range route');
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

describe('repeatTerminal', () => {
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
    ['a repeat wallet', read(notes), /^1 wallet was among the largest buyers/],
    ['no repeat wallet', read(notes.slice(0, 1)), /^No wallet is among the largest buyers/],
  ])(
    'starts with the finding and holds no link syntax and no URL before the sources: %s',
    (_name, report, first) => {
      const text = repeatTerminal(report, options);
      const lines = text.split('\n');
      expect(lines[0]).toMatch(first);
      // The sources come last, before the CoinGecko line; a list that cites nothing has none.
      const end = lines.includes('Sources') ? lines.indexOf('Sources') : lines.length - 2;
      expect(lines.slice(0, end).join('\n')).not.toMatch(/https?:\/\/|\]\(|\*\*/);
      expect(text).toContain('not who owns a wallet or why it bought');
      expect(text).not.toMatch(ACCUSATION);
      expect(text).toContain('Powered by CoinGecko API: https://www.coingecko.com/en/api/');
    },
  );

  it('cites the wallet and its largest transaction in the table, each under its own name', () => {
    const text = repeatTerminal(read(notes), options);
    expect(text).toMatch(/Wallet +Total +News items +Tokens\n {2}Wall…1111 \[1\]/);
    expect(text).toMatch(
      /\[1\] Wallet Wall…1111: https:\/\/explorer\.test\/account\/Wallet1111111111/,
    );
    expect(text).toMatch(/Transaction .+: https:\/\/explorer\.test\/tx/);
  });
});

describe('repeat early buyers across note formats', () => {
  const buy = { wallet: 'W', usd: 500 };
  const earlier = (title: string, quote = title, format = NOTE_FORMATS.whoknew - 1) =>
    noteOf({
      newsId: 1,
      symbol: 'RAY',
      title,
      quote,
      coinName: 'Raydium',
      format,
      pools: [covered(buy)],
    });
  const withoutCoinName = (note: WhoKnewNote): WhoKnewNote => {
    const { coin: _coin, ...why } = note.why ?? { tag: '', match: '' };
    return { ...note, why };
  };
  const current = noteOf({
    newsId: 2,
    symbol: 'KMNO',
    publishedAt: later,
    pools: [covered(buy)],
  });
  const subjectFields = ['title', 'summary'] as const;

  it('counts the distinct tokens of a wallet and marks the events of an earlier version', () => {
    const { buyers, earlierRead } = read([earlier('RAY jumps after listing'), current]);
    expect(buyers).toHaveLength(1);
    expect(buyers[0]?.tokenCount).toBe(2);
    expect(buyers[0]?.events.map((event) => [event.symbol, event.earlier])).toEqual([
      ['KMNO', false],
      ['RAY', true],
    ]);
    expect(earlierRead).toBe(1);
  });

  it.each([
    ['a title that names the coin', earlier('Raydium raises fees'), true],
    [
      'a title with a typo, the summary quote names the coin',
      earlier('Radium supports distribution', 'Raydium said it can distribute 0.3% of volume'),
      true,
    ],
    [
      'a note written before the entity rules: it may be about another asset',
      earlier('Raydium raises fees', 'Raydium raises fees', MAPPING_RULES_FORMAT - 1),
      false,
    ],
    ['neither the title nor the quote names the coin', earlier('Fees rise', 'Fees rise'), false],
    ['a note with no stored link to the coin', { ...earlier('Raydium'), why: undefined }, false],
    ['a note whose coin name Angler did not give', withoutCoinName(earlier('Raydium')), false],
  ])('stillMapped: %s', (_name, note, expected) => {
    expect(stillMapped(note, subjectFields)).toBe(expected);
  });

  it('reads the earlier-format notes that still map, and no others, from the store', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'repeat-formats-'));
    const config = loadConfig({
      DEMO_MODE: 'false',
      COINGECKO_API_KEY: 'x',
      LLM_API_KEY: 'x',
      LLM_MODEL: 'x',
      MOVERS_DATA_DIR: dataDir,
    });
    const whoKnew = createWhoKnew(config);
    const hidden = noteOf({
      newsId: 3,
      symbol: 'BBB',
      publishedAt: '2026-12-08T11:00:00.000Z',
      title: 'No mention',
      coinName: 'Bee',
      format: NOTE_FORMATS.whoknew - 2,
      pools: [covered(buy)],
    });
    for (const note of [earlier('RAY jumps after listing'), hidden, current]) {
      await whoKnew.store.save(note);
    }

    expect((await whoKnew.list()).map((note) => note.id)).toEqual(['2-KMNO']);
    expect((await whoKnew.repeatNotes()).map((note) => note.id).sort()).toEqual([
      '1-RAY',
      '2-KMNO',
    ]);
    const report = await whoKnew.repeatBuyers();
    expect(report.buyers.map((b) => b.wallet)).toEqual(['W']);
    expect(report.earlierRead).toBe(1);
  });
});

describe('soldText', () => {
  it.each([
    [
      { soldUsd: 279.26, soldCount: 2 },
      'the same wallet sold $279.26 in 2 sell trades in the window',
    ],
    [{ soldUsd: 0, soldCount: 0 }, 'the same wallet made no sell in the window'],
    [{}, 'the note holds no figure for what it sold in the window'],
  ])('says what the wallet sold in plain words: %j', (event, text) => {
    expect(soldText(event)).toBe(text);
  });
});

describe('repeatEarlyBuyers: one trade under several headlines', () => {
  // Three news items about one token, published 90 s apart: their 15-minute windows overlap and the
  // same transaction is the largest purchase of the wallet before each.
  const at = (time: string) => `2026-11-19T${time}.000Z`;
  const overlapping = [
    ['11:00:00', '10:45:00'],
    ['11:01:02', '10:46:02'],
    ['11:01:31', '10:46:31'],
  ].map(([published = '', from = ''], index) =>
    noteOf({
      newsId: 10 + index,
      symbol: 'SOL',
      title: `Headline ${index}`,
      publishedAt: at(published),
      window: `${at(from)} to ${at(published)}`,
      pools: [covered({ wallet: 'W', usd: 5_000 + index, tx: 'SharedSig', txUsd: 5_000 })],
    }),
  );
  const apart = noteOf({
    newsId: 20,
    symbol: 'SOL',
    title: 'A later headline',
    publishedAt: at('15:00:00'),
    window: `${at('14:45:00')} to ${at('15:00:00')}`,
    pools: [covered({ wallet: 'W', usd: 100, tx: 'OtherSig' })],
  });

  it('flags the transaction once, with the headlines it is the evidence under', () => {
    const [buyer] = read([...overlapping, apart]).buyers;
    expect(buyer?.newsCount).toBe(4);
    expect(buyer?.shared).toEqual([
      {
        tx: 'SharedSig',
        txUrl: 'https://explorer.test/tx',
        txUsd: 5_000,
        noteIds: ['10-SOL', '11-SOL', '12-SOL'],
      },
    ]);
    expect(sharedText(buyer?.shared ?? [])).toBe('3 headlines · 1 shared transaction');
    expect(
      repeatMarkdown(read([...overlapping, apart]), { coingeckoUrl: 'https://cg.test' }),
    ).toContain('3 headlines · 1 shared transaction');
  });

  it('marks the shared transaction on each note it is the evidence of, with the other headlines', () => {
    const { buyers } = read([...overlapping, apart]);
    expect([...sharedInNote(buyers, '11-SOL')]).toEqual([['SharedSig', 2]]);
    expect(alsoSharedText(2)).toBe('Also the largest purchase before 2 other headlines');
    expect(alsoSharedText(1)).toBe('Also the largest purchase before 1 other headline');
    expect(sharedInNote(buyers, '20-SOL').size).toBe(0);
  });

  it('never sums the trades of overlapping windows twice', () => {
    const [buyer] = read([...overlapping, apart]).buyers;
    // The largest of the three overlapping figures, plus the window that stands apart.
    expect(buyer?.totalUsd).toBe(5_002 + 100);
    expect(buyer?.folded).toBe(2);
  });

  it('marks a total with folded events as a lower bound in every text view', () => {
    const report = read([...overlapping, apart]);
    const options = { coingeckoUrl: 'https://cg.test' };
    expect(repeatMarkdown(report, options)).toContain('at least $5.10K in total');
    expect(repeatTerminal(report, options)).toContain('at least $5.10K');
  });

  it('shows an exact total with no mark when no event is folded', () => {
    expect(totalText({ totalUsd: 5_100, folded: 0 })).toBe('$5.10K');
    expect(totalText({ totalUsd: 5_100, folded: 1 })).toBe('at least $5.10K');
    const report = read([overlapping[0] as WhoKnewNote, apart]);
    expect(repeatMarkdown(report, { coingeckoUrl: 'https://cg.test' })).not.toContain('at least');
  });

  it('flags nothing and sums every event when no window overlaps another', () => {
    const [buyer] = read([overlapping[0] as WhoKnewNote, apart]).buyers;
    expect(buyer?.shared).toEqual([]);
    expect(buyer?.folded).toBe(0);
    expect(buyer?.totalUsd).toBe(5_000 + 100);
  });

  it('keeps windows of two tokens apart, even when they overlap in time', () => {
    const other = noteOf({
      newsId: 30,
      symbol: 'BBB',
      publishedAt: at('11:00:00'),
      window: `${at('10:45:00')} to ${at('11:00:00')}`,
      pools: [covered({ wallet: 'W', usd: 70 })],
    });
    const [buyer] = read([overlapping[0] as WhoKnewNote, other]).buyers;
    expect(buyer?.totalUsd).toBe(5_000 + 70);
    expect(buyer?.folded).toBe(0);
  });
});
