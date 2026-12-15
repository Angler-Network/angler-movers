import { describe, expect, it } from 'vitest';
import type { NewsEvent } from '../arrival/feed/event.ts';
import { loadConfig } from '../config/config.ts';
import { checkGrounding, toPlainText } from '../note/index.ts';
import { evidenceById } from '../note/render/placeholders.ts';
import {
  type RawTransfer,
  RpcUnavailableError,
  type TransferSource,
} from '../sources/solana/index.ts';
import { SEC, T, trade } from '../testing/prenews.ts';
import { candle, demoConfig, event, fakeCoingecko, liveConfig, MINT } from '../testing/whoknew.ts';
import { type BuildDeps, finish, prepare } from './analysis/build.ts';
import { noFlowLine } from './analysis/no-flow.ts';
import { whoKnewNoteSchema } from './note-schema.ts';
import { listedBuyers } from './repeat/buyers.ts';
import { repeatEarlyBuyers } from './repeat/repeat.ts';
import { repeatMarkdown } from './repeat/repeat-text.ts';
import { refreshPriceAfter } from './watch/refresh.ts';

const NOW = T + 10 * 60 * SEC;

/** What a reader must never be told: nothing here accuses a wallet. */
const ACCUSATION = /insider|front.?run|illegal|fraud|cheat|scam|leak|tipped|manipulat|guilty|knew/i;

const trades = [
  trade(300, { wallet: 'BigBuyerWallet', usd: 9000, txHash: 'BigBuyerTx' }),
  trade(200, { wallet: 'SmallBuyerWallet', usd: 400, txHash: 'SmallBuyerTx' }),
  trade(100, { kind: 'sell', wallet: 'SellerWallet', usd: 700 }),
  trade(900, { wallet: 'EarlierWallet', usd: 300 }),
];
const candles = [candle(1, 1, 1.1), candle(2, 1.1, 1.2), candle(3, 1.2, 1.5)];
/** A pool so busy that one page of 300 holds only its last 80 seconds. */
const busy = Array.from({ length: 400 }, (_, i) => trade(0.2 * i + 0.1, { usd: 20 }));

type Data = Parameters<typeof fakeCoingecko>[1];

const covered: Data = { trades, candles };

const signers: Record<string, string> = {
  BigBuyerTx: 'BigBuyerWallet',
  SmallBuyerTx: 'SmallBuyerWallet',
};
const credit = (owner: string): RawTransfer['received'] => [{ owner, amount: '1000' }];
const received = (txHash: string, to: RawTransfer['received']): RawTransfer => ({
  fetchedAt: new Date(NOW).toISOString(),
  mint: MINT,
  received: txHash in signers ? to : [],
});

/** Each transaction credits its signer, unless the test says otherwise. */
const creditsSigner: TransferSource = {
  transfer: async (txHash) => received(txHash, credit(signers[txHash] ?? '')),
};

async function note(
  config: typeof liveConfig,
  data: Data = covered,
  about: NewsEvent = event,
  onSkip?: (reason: string) => void,
  transfers: TransferSource = creditsSigner,
  now = NOW,
) {
  const source = fakeCoingecko(config, data);
  const deps: BuildDeps = {
    config,
    source,
    transfers,
    warn: () => undefined,
    now: () => now,
  };
  return finish(about, await prepare(about, deps), deps, onSkip);
}

type Note = NonNullable<Awaited<ReturnType<typeof note>>>;
const text = (n: Note | null) =>
  n
    ? [n.draft.headline, ...n.draft.sentences.map((s) => s.text)]
        .map((t) => toPlainText(t, evidenceById(n.evidence)))
        .join('\n')
    : '';

const cappedConfig = loadConfig({
  DEMO_MODE: 'false',
  COINGECKO_API_KEY: 'key-that-must-not-leak',
  LLM_API_KEY: 'x',
  LLM_MODEL: 'x',
  PRENEWS_WINDOW_SEC: '600',
  COINGECKO_TRADES_RANGE_MAX_PAGES: '1',
});

const scenarios: [string, () => Promise<Note | null>][] = [
  ['the range holds the window', () => note(liveConfig)],
  ['the range read stopped on its page limit', () => note(cappedConfig, { trades: busy, candles })],
  ['no candle after the publication', () => note(liveConfig, { trades, candles: [] })],
  ['a failed candles route', () => note(liveConfig, { trades, noCandles: true })],
  ['a quiet pool, no trade at all', () => note(liveConfig, { trades: [], candles })],
  ['a recording', () => note(demoConfig, covered)],
];

describe('Who knew note', () => {
  it.each(scenarios)('is grounded, sourced, and never accuses: %s', async (_name, build) => {
    const n = await build();
    expect(n).not.toBeNull();
    if (!n) return;
    expect(whoKnewNoteSchema.safeParse(n).success).toBe(true);
    expect(checkGrounding(n.draft, n.evidence)).toEqual({ ok: true });
    expect(text(n)).not.toMatch(ACCUSATION);
    expect(text(n)).toContain('does not show who owns the wallets or why they traded');
    const article = n.evidence.find((i) => i.kind === 'news' && i.value === event.title);
    expect(article?.source).toMatchObject({ provider: 'angler', url: event.url });
  });

  it("keeps a title in the post's language with its language and the English summary Angler gives", async () => {
    const chinese: NewsEvent = {
      ...event,
      title: '前 Chainlink Labs DeFi 负责人加入 Kamino',
      lang: 'zh',
      summary: 'Kamino names a head of strategic initiatives.',
    };
    const n = await note(liveConfig, covered, chinese);
    expect(n?.news).toMatchObject({ language: 'Chinese', summary: chinese.summary });
    expect(n?.evidence.map((i) => i.label)).toContain(
      "Angler's English summary of the post (the post is in Chinese)",
    );
    const english = await note(liveConfig, covered, {
      ...event,
      lang: 'en',
      summary: 'A summary.',
    });
    expect(english?.news).not.toHaveProperty('language');
    expect(english?.news).not.toHaveProperty('summary');
  });

  it.each([
    [
      'a translated title',
      { titleTranslated: true, language: 'Korean' },
      { field: 'title', translated: true, language: 'Korean' },
      ['English title Angler gives the post (the post is in Korean)'],
      /title of the news/,
    ],
    [
      'a translated summary',
      {},
      { field: 'summary', translated: true, language: 'Korean' },
      ['first sentence of the English summary Angler gives the post (the post is in Korean)'],
      /summary of the news/,
    ],
    [
      'the title of an English post',
      {},
      { field: 'title', translated: false },
      ['the title of the news'],
      /English/,
    ],
  ] as const)(
    'quotes %s as what it is, never as the title of the news',
    async (_name, extra, match, wanted, never) => {
      const about: NewsEvent = {
        ...event,
        ...extra,
        symbol: 'TKN',
        match: { kind: 'symbol', quote: 'TKN burns tokens', ...match },
      };
      const n = await note(liveConfig, covered, about);
      const shown = text(n);
      for (const words of wanted) expect(shown).toContain(words);
      expect(shown).not.toMatch(never);
      const labels = (n?.evidence ?? []).map((i) => i.label).join('\n');
      for (const words of wanted) expect(labels).toContain(words);
    },
  );

  it('names CoinGecko, not Angler, as the source of the limit sentences about the trades', async () => {
    const n = await note(liveConfig, covered);
    const byId = evidenceById(n?.evidence ?? []);
    const limits = (n?.draft.sentences ?? []).filter((s) =>
      /does not show who owns|names the wallet that signed/.test(s.text),
    );
    expect(limits).toHaveLength(2);
    for (const { evidence } of limits) {
      expect(evidence.map((id) => byId.get(id)?.source.provider)).toEqual(
        evidence.map(() => 'coingecko'),
      );
    }
  });

  it('lists the largest buyers of the window first, each wallet and transaction linked to the explorer', async () => {
    const n = await note(liveConfig, covered);
    const wallets = n?.evidence.filter((i) => i.label.endsWith(': wallet'));
    // EarlierWallet bought before the window and the seller is not a buyer: neither is listed.
    expect(wallets?.map((i) => i.value)).toEqual(['BigBuyerWallet', 'SmallBuyerWallet']);
    expect(wallets?.[0]?.source.url).toBe('https://solscan.io/account/BigBuyerWallet');
    expect(n?.evidence.find((i) => i.value === 'BigBuyerTx')?.source.url).toBe(
      'https://solscan.io/tx/BigBuyerTx',
    );
  });

  it.each<[string, TransferSource, string[], string[]]>([
    [
      'the transaction credits another wallet',
      { transfer: async (tx) => received(tx, credit('RealOwnerWallet')) },
      [
        'received the token in transaction',
        'signed. The signer bought',
        'The agent read each listed transaction',
      ],
      ['Signer of buys'],
    ],
    [
      'the transaction credits several other wallets',
      {
        transfer: async (tx) =>
          received(tx, [...credit('RelayWalletOne'), ...credit('RelayWalletTwo')]),
      },
      [
        'Signer of buys before publication',
        'does not show which wallet received the token',
        'could not tell from the listed transactions which wallet received the token',
      ],
      ['Buyer before publication', 'received the token in transaction', 'read each listed'],
    ],
    [
      'the transaction cannot be read',
      {
        transfer: async () => {
          throw new Error('not found');
        },
      },
      ['Signer of buys before publication', 'the wallets are signers'],
      ['Buyer before publication', 'read each listed'],
    ],
    [
      'the transaction credits the signer',
      creditsSigner,
      ['Buyer before publication', 'received the token in it. The signer bought'],
      ['Signer of buys'],
    ],
  ])(
    'calls a wallet a buyer only where the transaction shows it: %s',
    async (_name, transfers, yes, no) => {
      const n = await note(liveConfig, covered, event, undefined, transfers);
      const out = text(n);
      for (const phrase of yes) expect(out).toContain(phrase);
      for (const phrase of no) expect(out).not.toContain(phrase);
      expect(
        checkGrounding(n?.draft ?? { headline: '', sentences: [] }, n?.evidence ?? []),
      ).toEqual({
        ok: true,
      });
    },
  );

  it('stores the receiving wallet next to the signer, and reads no more transactions than the budget', async () => {
    let reads = 0;
    const counting: TransferSource = {
      transfer: async (tx) => {
        reads++;
        return received(tx, credit('RealOwnerWallet'));
      },
    };
    const n = await note(liveConfig, covered, event, undefined, counting);
    const value = (id: string | undefined) => n?.evidence.find((i) => i.id === id)?.value;
    const [first] = n?.summary?.[0]?.buyers ?? [];
    expect([value(first?.wallet), value(first?.receiver)]).toEqual([
      'BigBuyerWallet',
      'RealOwnerWallet',
    ]);
    expect(reads).toBe(2);

    reads = 0;
    const capped = { ...liveConfig, whoKnew: { ...liveConfig.whoKnew, receiverMaxCalls: 1 } };
    const few = await note(capped, covered, event, undefined, counting);
    expect(reads).toBe(1);
    expect(few?.summary?.[0]?.buyers.map((b) => b.receiver !== undefined)).toEqual([true, false]);
  });

  it('says it read the transactions only for the buyers it read, and stops reading when the node limits the calls', async () => {
    let reads = 0;
    const limited: TransferSource = {
      transfer: async () => {
        reads++;
        throw new RpcUnavailableError('limited');
      },
    };
    const n = await note(liveConfig, covered, event, undefined, limited);
    expect(reads).toBe(1);
    expect(text(n)).toContain('the wallets are signers');

    const some: TransferSource = {
      transfer: async (tx) => received(tx, tx === 'BigBuyerTx' ? credit('BigBuyerWallet') : []),
    };
    const half = text(await note(liveConfig, covered, event, undefined, some));
    expect(half).toContain('in some of the listed transactions only');
    expect(half).not.toContain('read each listed transaction');
  });

  it('lists no buyer below the minimum, and says what the minimum is', async () => {
    const dust: Data = {
      trades: [
        trade(100, { wallet: 'DustWallet', usd: 0.66 }),
        trade(90, { wallet: 'DustWallet', usd: 0.23 }),
        trade(80, { kind: 'sell', wallet: 'SellerWallet', usd: 585 }),
      ],
    };
    const n = await note(liveConfig, dust);
    expect(text(n)).toContain('lists no wallet that bought $100.00 or more before publication');
    expect(n?.summary?.[0]?.buyers).toEqual([]);
    expect(n?.evidence.some((i) => i.value === 'DustWallet')).toBe(false);
  });

  it('computes the price change after the publication from the candles after it', async () => {
    const n = await note(liveConfig, covered);
    const change = n?.evidence.find((i) => i.label === 'Pool price change after publication');
    expect(change?.value).toBeCloseTo(50, 5);
    // A candle still forming when the data was fetched is not used: its close is not final.
    const forming = await note(liveConfig, { trades, candles: [...candles, candle(10, 1.5, 9)] });
    expect(
      forming?.evidence.find((i) => i.label === 'Pool price change after publication')?.value,
    ).toBeCloseTo(50, 5);
    const none = await note(liveConfig, { trades, candles: [] });
    expect(none?.evidence.some((i) => i.label === 'Pool price change after publication')).toBe(
      false,
    );
    expect(text(none)).toContain('no whole candle after publication');
  });

  it('says how little of the horizon one late candle covers, as the pool was silent until minute 5', async () => {
    const n = await note(liveConfig, { trades, candles: [candle(5, 1, 0.9)] });
    const out = text(n);
    expect(out).toContain('over 8 Dec 2026, 12:05 to 12:06 UTC, measured on 1 candle,');
    expect(out).toContain('8 Dec 2026, 12:00 to 13:00 UTC');
    expect(out).toContain(
      'It had not passed when the data was read, so the price after covers only part of it',
    );
    expect(n?.priceAfter).toMatchObject({
      horizonEndsAt: new Date(T + 3600 * SEC).toISOString(),
      complete: false,
    });
  });

  describe('reading the price after again', () => {
    const early = [candle(5, 1, 0.9)];
    const later = [candle(5, 1, 0.9), candle(20, 0.9, 1.2), candle(59, 1.2, 1.8)];
    const refresh = async (first: Note, data: Data) => {
      const source = fakeCoingecko(liveConfig, data);
      const deps: BuildDeps = {
        config: liveConfig,
        source,
        transfers: creditsSigner,
        warn: () => undefined,
        now: () => T + 61 * 60 * SEC,
      };
      return refreshPriceAfter(first, deps);
    };

    it('replaces only the price after: the buyers, the coverage and the other sentences stay as posted', async () => {
      const first = await note(liveConfig, { trades, candles: early });
      if (!first) throw new Error('no note');
      const again = await refresh(first, { candles: later });
      expect(again).toBeDefined();
      if (!again) return;

      const oldAfter = new Set(first.priceAfter?.pools?.flatMap((p) => p.items));
      const untouched = first.evidence.filter((item) => !oldAfter.has(item.id));
      for (const item of untouched) expect(again.evidence).toContainEqual(item);
      expect(again.summary?.[0]?.buyers).toEqual(first.summary?.[0]?.buyers);

      const old = new Set(first.priceAfter?.pools?.flatMap((p) => p.sentences));
      const stay = first.draft.sentences.filter((_, index) => !old.has(index));
      for (const sentence of stay) expect(again.draft.sentences).toContainEqual(sentence);
      const brief = (n: Note) => (n.brief ?? []).map((i) => n.draft.sentences[i]?.text);
      const notAfter = (t: string | undefined) =>
        !t?.includes('price after publication') && !t?.startsWith('After publication');
      expect(brief(again).filter(notAfter)).toEqual(brief(first).filter(notAfter));
      expect(brief(again).some((t) => t?.startsWith('After publication the pool price'))).toBe(
        true,
      );

      const after = text(again);
      expect(after).toContain('measured on 3 candles');
      expect(after).toContain('and it had passed when the data was read');
      expect(after).not.toContain('measured on 1 candle');
      expect(again.priceAfter).toMatchObject({ complete: true });
      expect(again.priceAfter?.refreshedAt).toBe(new Date(T + 61 * 60 * SEC).toISOString());
      expect(again.createdAt).toBe(first.createdAt);
      expect(checkGrounding(again.draft, again.evidence)).toEqual({ ok: true });
      const change = again.evidence.find((i) => i.id === again.summary?.[0]?.after?.change);
      expect(change?.value).toBeCloseTo(80, 5);
      for (const part of again.priceAfter?.pools ?? []) {
        for (const index of part.sentences) {
          expect(again.draft.sentences[index]?.text).toMatch(/horizon|After publication/);
        }
      }
    });

    it('keeps the stored note when the candles cannot be read, or when it records no price after', async () => {
      const first = await note(liveConfig, { trades, candles: early });
      if (!first) throw new Error('no note');
      expect(await refresh(first, { noCandles: true })).toBeUndefined();
      const { priceAfter: _recorded, ...old } = first;
      expect(await refresh(old as Note, { candles: later })).toBeUndefined();
    });
  });

  it('measures over the horizon only, and says it had passed, when the note is written later', async () => {
    const later = [...candles, candle(59, 1.5, 3), candle(60, 3, 9)];
    const n = await note(
      liveConfig,
      { trades, candles: later },
      event,
      undefined,
      creditsSigner,
      T + 61 * 60 * SEC,
    );
    const value = (label: string) => n?.evidence.find((i) => i.label === label)?.value;
    expect(value('Number of candles used after publication')).toBe(4);
    expect(value('Pool price at the end of the last candle used')).toBe(3);
    expect(value('Pool price change after publication')).toBeCloseTo(200, 5);
    expect(text(n)).toContain('and it had passed when the data was read');
    expect(n?.priceAfter?.complete).toBe(true);
  });

  const coverage: [string, Data, string[], string[]][] = [
    [
      'the window is held and compared with the baseline',
      covered,
      ['The trade data covers the whole window.', 'In the baseline window'],
      ['do not cover the whole window'],
    ],
    [
      'a quiet pool with no trade in the window gets one line, and it is covered',
      { trades: [] },
      ['The data holds no trade of the pool'],
      ['do not cover', 'the data holds', 'baseline'],
    ],
  ];
  it.each(coverage)('states what the data covers: %s', async (_name, data, yes, no) => {
    const out = text(await note(liveConfig, { candles, ...data }));
    for (const phrase of yes) expect(out).toContain(phrase);
    for (const phrase of no) expect(out).not.toContain(phrase);
  });

  it('shows times as a clock range in UTC, and keeps the ISO text in the evidence', async () => {
    const n = await note(liveConfig, covered);
    expect(text(n)).toContain('8 Dec 2026, 11:50 to 12:00 UTC');
    expect(text(n)).toContain('8 Dec 2026, 12:00 UTC');
    expect(
      n?.evidence.some(
        (i) =>
          i.value === `${new Date(T - 600 * SEC).toISOString()} to ${new Date(T).toISOString()}`,
      ),
    ).toBe(true);
  });

  it('summarises each pool with ids of stored evidence, buyers largest first, and names the sentences a short post keeps', async () => {
    const n = await note(liveConfig, covered);
    const ids = new Set(n?.evidence.map((i) => i.id));
    const [pool] = n?.summary ?? [];
    const cells = [
      pool?.pool,
      pool?.buyUsd,
      pool?.sellUsd,
      pool?.wallets,
      pool?.covered,
      pool?.after?.change,
    ];
    for (const id of cells) expect(ids.has(id ?? '')).toBe(true);
    const value = (id: string | undefined) => n?.evidence.find((i) => i.id === id)?.value;
    expect(pool?.buyers.map((b) => value(b.wallet))).toEqual([
      'BigBuyerWallet',
      'SmallBuyerWallet',
    ]);
    const kept = (n?.brief ?? []).map((index) => n?.draft.sentences[index]?.text ?? '');
    const plain = kept.map((t) => toPlainText(t, evidenceById(n?.evidence ?? [])));
    expect(plain.join(' ')).toContain('does not show who owns the wallets or why they traded');
    expect(plain.join(' ')).toContain('The trade data covers the whole window.');
    // #221: the finding stays in a short post; the baseline and the horizon go first.
    expect(plain.join(' ')).toMatch(/buy trades? worth/);
    expect(plain.join(' ')).toMatch(/(Buyer|Signer of buys) before publication/);
    expect(plain.join(' ')).not.toContain('In the baseline window');
    expect(plain.join(' ')).not.toContain('The horizon of the price after');
  });

  it('marks the figures of a read cut by its page limit as partial, and compares nothing', async () => {
    const n = await note(cappedConfig, { candles, trades: busy });
    const figures = n?.evidence.filter((i) =>
      /^(Buy|Sell) volume|^Number of (buy|sell) trades|^Number of wallets/.test(i.label),
    );
    expect(figures?.length).toBeGreaterThan(0);
    for (const item of figures ?? []) expect(item.label).toContain('partial: data from');
    expect(n?.summary?.[0]).toMatchObject({ empty: false, dataFor: 'none' });
    expect(text(n)).toMatch(
      /cover only part of the window, .+ UTC.*so the figures describe that part of it/,
    );
    expect(n?.summary?.[0]?.covers).toBeDefined();
    expect(text(n)).toContain('is not compared with the flow before it');
  });

  it('says no trades only of a window the data covers, and stores that zero', async () => {
    const all = await note(liveConfig, { candles, trades: [] });
    expect(all?.summary?.[0]).toMatchObject({ empty: true, dataFor: 'whole' });
    expect(all?.evidence.find((i) => i.label.startsWith('Buy volume'))?.value).toBe(0);
    expect(all && noFlowLine(all)).toBe('No trades in the window');
  });

  it('uses the singular for a count of one', async () => {
    const out = text(
      await note(liveConfig, { trades: [trade(100, { wallet: 'OnlyWallet', usd: 140 })] }),
    );
    expect(out).toContain('the data holds 1 buy trade worth');
    expect(out).toContain('0 sell trades');
    expect(out).toContain('made by 1 wallet.');
    expect(out).toContain('before it, there were no trades.');
    expect(out).not.toContain('made by 0 wallets');
  });

  it('writes no note when no pool has trade data, and says why', async () => {
    const reasons: string[] = [];
    expect(await note(liveConfig, { noTrades: true }, event, (r) => reasons.push(r))).toBeNull();
    expect(reasons).toEqual([`no pool of ${event.symbol} holds trades that could be read`]);
  });
});

// The route can trail the chain: a note written right after the publication reads only up to now minus the lag.
describe('Who knew note: trades the route has not indexed yet (issue 247)', () => {
  it('says when the data ends and how long before the publication', async () => {
    const ends = '11:59:40 UTC, 20 s';
    const n = await note(liveConfig, covered, event, undefined, creditsSigner, T + 10 * SEC);
    expect(text(n)).toContain(
      `cover only part of the window, 8 Dec 2026, 11:50 to 11:59 UTC, so the figures describe that part of it. The data ends at ${ends} before publication.`,
    );
    const end = n?.evidence.find((i) => i.id === n.summary?.[0]?.dataEnd);
    expect(end?.value).toBe(`at ${ends} before publication`);
    expect(n?.evidence.some((i) => i.label.includes(`partial: data ends at ${ends}`))).toBe(true);
    expect(checkGrounding(n?.draft ?? { headline: '', sentences: [] }, n?.evidence ?? [])).toEqual({
      ok: true,
    });
  });
});

describe('Who knew note: a wallet that bought and sold in the window', () => {
  const both: Data = {
    trades: [
      trade(300, { wallet: 'BotWallet', usd: 9000, txHash: 'BotBuy' }),
      trade(250, { wallet: 'BotWallet', kind: 'sell', usd: 9500 }),
      trade(200, { wallet: 'NetWallet', usd: 5000, txHash: 'NetBuy' }),
      trade(150, { wallet: 'NetWallet', kind: 'sell', usd: 1000 }),
    ],
  };
  const second = {
    ...event,
    newsId: 4243,
    title: 'A second story about the token',
    url: 'https://news.example.com/second',
  };

  it('lists it apart with both figures, states the sells of each buyer, and stays neutral', async () => {
    const n = await note(liveConfig, both);
    expect(n).not.toBeNull();
    if (!n) return;
    const byLabel = (start: string) => n.evidence.filter((i) => i.label.startsWith(start));
    const buyers = byLabel('Largest buyer before publication').filter((i) =>
      i.label.endsWith(': wallet'),
    );
    expect(buyers.map((i) => i.value)).toEqual(['NetWallet']);
    const apart = byLabel('Wallet that bought and sold before publication');
    expect(apart.map((i) => [i.label.split(': ')[1], i.value])).toEqual([
      ['wallet', 'BotWallet'],
      ['amount bought', 9000],
      ['amount sold in the same window', 9500],
      ['number of sells in the same window', 1],
    ]);
    expect(
      byLabel('Largest buyer before publication').find((i) =>
        i.label.endsWith('amount sold in the same window'),
      )?.value,
    ).toBe(1000);
    const words = text(n);
    expect(words).toContain('Bought and sold in the window: wallet BotWallet');
    expect(words).toContain('The same signer sold');
    expect(words).not.toMatch(ACCUSATION);
    expect(whoKnewNoteSchema.safeParse(n).success).toBe(true);
    expect(checkGrounding(n.draft, n.evidence)).toEqual({ ok: true });
    expect(n.summary?.[0]?.boughtAndSold).toHaveLength(1);
  });

  it('leaves it out of the repeat early buyers, and shows what a repeat buyer sold', async () => {
    const notes = [await note(liveConfig, both), await note(liveConfig, both, second)];
    const found = notes.flatMap((n) => (n ? [n] : []));
    const report = repeatEarlyBuyers(found, { maxWindows: 5, minBuyUsd: 100 });
    expect(report.buyers.map((b) => b.wallet)).toEqual(['NetWallet']);
    expect(report.buyers[0]?.events.map((e) => [e.soldUsd, e.soldCount])).toEqual([
      [1000, 1],
      [1000, 1],
    ]);
    const words = repeatMarkdown(report, { coingeckoUrl: 'https://cg.test' });
    expect(words).toContain('sold $1.00K in 1 sell trade');
    expect(words).not.toContain('BotWallet');
  });
});

describe('Who knew note: who the buyers are (#351)', () => {
  const second = {
    ...event,
    newsId: 4244,
    title: 'Another story about the token',
    url: 'https://news.example.com/another',
  };

  it('counts two signers that credit one receiver as one buyer, with the sum they credited', async () => {
    const data: Data = {
      candles,
      trades: [
        trade(300, { wallet: 'SignerOne', usd: 3000, txHash: 'TxOne' }),
        trade(200, { wallet: 'SignerTwo', usd: 2000, txHash: 'TxTwo' }),
      ],
    };
    const sameOwner: TransferSource = {
      transfer: async (tx) => ({
        fetchedAt: new Date(NOW).toISOString(),
        mint: MINT,
        received: tx.startsWith('Tx') ? credit('SharedOwner') : [],
      }),
    };
    const n = await note(liveConfig, data, event, undefined, sameOwner);
    const [pool] = n?.summary ?? [];
    expect(pool?.buyers).toHaveLength(1);
    const value = (id: string | undefined) => n?.evidence.find((i) => i.id === id)?.value;
    const [buyer] = pool?.buyers ?? [];
    expect([value(buyer?.receiver), value(buyer?.usd), value(buyer?.signers)]).toEqual([
      'SharedOwner',
      5000,
      2,
    ]);
    expect(text(n)).toContain('2 signers credited this wallet');
    expect(n && listedBuyers(n)).toBe(1);
    expect(checkGrounding(n?.draft ?? { headline: '', sentences: [] }, n?.evidence ?? [])).toEqual({
      ok: true,
    });
  });

  it('lists a wallet whose trades read as automated last, says what they show, and leaves it out of the repeat buyers', async () => {
    const data: Data = {
      candles,
      trades: [
        ...Array.from({ length: 40 }, (_, i) =>
          trade(500 - i * 10, { wallet: 'BotWallet', usd: 30, txHash: `BotTx${i}` }),
        ),
        trade(100, { wallet: 'RealWallet', usd: 400, txHash: 'RealTx' }),
      ],
    };
    const first = await note(liveConfig, data);
    const next = await note(liveConfig, data, second);
    const [pool] = first?.summary ?? [];
    const value = (id: string | undefined) => first?.evidence.find((i) => i.id === id)?.value;
    expect(pool?.buyers.map((b) => value(b.wallet))).toEqual(['RealWallet', 'BotWallet']);
    expect(value(pool?.buyers[1]?.signs)).toBe('equal amounts');
    expect(pool?.buyers[0]?.signs).toBeUndefined();
    expect(text(first)).toContain(
      'The trades of the signer show: equal amounts, in 40 trades in the window',
    );
    expect(text(first)).toContain('made no sell in the window');
    const notes = [first, next].flatMap((n) => (n ? [n] : []));
    const report = repeatEarlyBuyers(notes, { maxWindows: 5, minBuyUsd: 100 });
    expect(report.buyers.map((b) => b.wallet)).toEqual(['RealWallet']);
  });
});
