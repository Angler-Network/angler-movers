import { describe, expect, it } from 'vitest';
import type { NewsEvent } from '../arrival/event.ts';
import { checkGrounding, toPlainText } from '../note/index.ts';
import { evidenceById } from '../note/placeholders.ts';
import type { BufferState } from '../prenews/index.ts';
import { SEC, series, T, trade } from '../prenews/testing.ts';
import {
  type RawTransfer,
  RpcUnavailableError,
  type TransferSource,
} from '../sources/solana/index.ts';
import { type BuildDeps, finish, prepare } from './build.ts';
import { whoKnewNoteSchema } from './model.ts';
import { noFlowLine } from './no-flow.ts';
import { refreshPriceAfter } from './refresh.ts';
import { repeatEarlyBuyers } from './repeat.ts';
import { repeatMarkdown } from './repeat-text.ts';
import { candle, demoConfig, event, fakeCoingecko, liveConfig, MINT, POOL } from './testing.ts';

const WINDOW = 600;
const NOW = T + 10 * 60 * SEC;

/** What a reader must never be told: nothing here accuses a wallet. */
const ACCUSATION = /insider|front.?run|illegal|fraud|cheat|scam|leak|tipped|manipulat|guilty|knew/i;

const trades = [
  trade(300, { wallet: 'BigBuyerWallet', usd: 9000, txHash: 'BigBuyerTx' }),
  trade(200, { wallet: 'SmallBuyerWallet', usd: 150, txHash: 'SmallBuyerTx' }),
  trade(100, { kind: 'sell', wallet: 'SellerWallet', usd: 700 }),
  trade(900, { wallet: 'EarlierWallet', usd: 300 }),
];
const candles = [candle(1, 1, 1.1), candle(2, 1.1, 1.2), candle(3, 1.2, 1.5)];
const recent = Array.from({ length: 300 }, (_, i) => trade(-2 * i - 1, { usd: 20 }));
const spanning = Array.from({ length: 300 }, (_, i) => trade(1800 - i * 8, { usd: 10 }));

const covered: BufferState = {
  pools: { [POOL]: { mint: MINT, all: series(trades, 2 * WINDOW + 60, -60) } },
};
const partial: BufferState = { pools: { [POOL]: { mint: MINT, all: series(trades, 400, 0) } } };
const empty: BufferState = { pools: {} };

type Data = Parameters<typeof fakeCoingecko>[1];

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
  buffer: BufferState,
  data: Data = { candles },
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
  return finish(about, await prepare(about, buffer, deps), buffer, deps, onSkip);
}

type Note = NonNullable<Awaited<ReturnType<typeof note>>>;
const text = (n: Note | null) =>
  n
    ? [n.draft.headline, ...n.draft.sentences.map((s) => s.text)]
        .map((t) => toPlainText(t, evidenceById(n.evidence)))
        .join('\n')
    : '';

const scenarios: [string, () => Promise<Note | null>][] = [
  ['the buffer holds the window', () => note(liveConfig, covered)],
  ['the buffer holds part of the window', () => note(liveConfig, partial)],
  ['no candle after the publication', () => note(liveConfig, covered, { candles: [] })],
  ['a failed candles route', () => note(liveConfig, covered, { noCandles: true })],
  ['a quiet pool, no trade at all', () => note(liveConfig, empty, { trades: [] })],
  ['a recording', () => note(demoConfig, empty, { trades, candles })],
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
      const n = await note(liveConfig, covered, { candles }, about);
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
      const n = await note(liveConfig, covered, { candles }, event, undefined, transfers);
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
    const n = await note(liveConfig, covered, { candles }, event, undefined, counting);
    const value = (id: string | undefined) => n?.evidence.find((i) => i.id === id)?.value;
    const [first] = n?.summary?.[0]?.buyers ?? [];
    expect([value(first?.wallet), value(first?.receiver)]).toEqual([
      'BigBuyerWallet',
      'RealOwnerWallet',
    ]);
    expect(reads).toBe(2);

    reads = 0;
    const capped = { ...liveConfig, whoKnew: { ...liveConfig.whoKnew, receiverMaxCalls: 1 } };
    const few = await note(capped, covered, { candles }, event, undefined, counting);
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
    const n = await note(liveConfig, covered, { candles }, event, undefined, limited);
    expect(reads).toBe(1);
    expect(text(n)).toContain('the wallets are signers');

    const some: TransferSource = {
      transfer: async (tx) => received(tx, tx === 'BigBuyerTx' ? credit('BigBuyerWallet') : []),
    };
    const half = text(await note(liveConfig, covered, { candles }, event, undefined, some));
    expect(half).toContain('in some of the listed transactions only');
    expect(half).not.toContain('read each listed transaction');
  });

  it('lists no buyer below the minimum, and says what the minimum is', async () => {
    const dust: BufferState = {
      pools: {
        [POOL]: {
          mint: MINT,
          all: series(
            [
              trade(100, { wallet: 'DustWallet', usd: 0.66 }),
              trade(90, { wallet: 'DustWallet', usd: 0.23 }),
              trade(80, { kind: 'sell', wallet: 'SellerWallet', usd: 585 }),
            ],
            2 * WINDOW + 60,
            -60,
          ),
        },
      },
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
    const forming = await note(liveConfig, covered, { candles: [...candles, candle(10, 1.5, 9)] });
    expect(
      forming?.evidence.find((i) => i.label === 'Pool price change after publication')?.value,
    ).toBeCloseTo(50, 5);
    const none = await note(liveConfig, covered, { candles: [] });
    expect(none?.evidence.some((i) => i.label === 'Pool price change after publication')).toBe(
      false,
    );
    expect(text(none)).toContain('no whole candle after publication');
  });

  it('says how little of the horizon one late candle covers, as the pool was silent until minute 5', async () => {
    const n = await note(liveConfig, covered, { candles: [candle(5, 1, 0.9)] });
    const out = text(n);
    expect(out).toContain('over 12:05 to 12:06 UTC, 8 Dec 2026, measured on 1 candle,');
    expect(out).toContain('12:00 to 13:00 UTC, 8 Dec 2026');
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
      const first = await note(liveConfig, covered, { candles: early });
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
      const first = await note(liveConfig, covered, { candles: early });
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
      covered,
      { candles: later },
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

  const coverage: [string, BufferState, Data, string[], string[]][] = [
    [
      'the window is held and compared with the baseline',
      covered,
      {},
      ['The trade data covers the whole window.', 'In the baseline window'],
      ['do not cover the whole window'],
    ],
    [
      'part of the window is held and nothing is compared',
      partial,
      {},
      ['These trades do not cover the whole window', 'is not compared with the flow before it'],
      ['In the baseline window', 'The trade data covers the whole window'],
    ],
    [
      'a quiet pool with no trade in the window gets one line, and it is covered',
      empty,
      { trades: [] },
      ['The data holds no trade of the pool'],
      ['do not cover', 'the data holds', 'baseline'],
    ],
    [
      'a busy pool: a full page of recent trades holds none of the window, in one line',
      empty,
      { trades: recent, large: recent },
      ['starts at', 'trades before it were not read', 'shows no figure for it'],
      ['holds no trade', 'The trade data covers the whole window', 'the data holds'],
    ],
  ];
  it.each(coverage)('states what the data covers: %s', async (_name, buffer, data, yes, no) => {
    const out = text(await note(liveConfig, buffer, { candles, ...data }));
    for (const phrase of yes) expect(out).toContain(phrase);
    for (const phrase of no) expect(out).not.toContain(phrase);
  });

  it('shows times as a clock range in UTC, and keeps the ISO text in the evidence', async () => {
    const n = await note(liveConfig, covered);
    expect(text(n)).toContain('11:50 to 12:00 UTC, 8 Dec 2026');
    expect(text(n)).toContain('12:00 UTC, 8 Dec 2026');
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

  it('describes the large trades alone when only they hold the window', async () => {
    const buffer: BufferState = {
      pools: {
        [POOL]: {
          mint: MINT,
          all: series(trades, 100, 0),
          large: series([trade(300, { wallet: 'WhaleWallet', usd: 50_000 })], 2 * WINDOW + 60, -60),
        },
      },
    };
    const n = await note(liveConfig, buffer);
    expect(text(n)).toContain('among trades above $1K only, the data holds 1 buy trade');
    expect(n?.evidence.some((i) => i.value === 'WhaleWallet')).toBe(true);
  });

  it('on a busy pool where no series holds the window, describes the series that has trades in it (the large trades)', async () => {
    const buffer: BufferState = {
      pools: {
        [POOL]: {
          mint: MINT,
          // All trades start after the publication; the large trades reach back into the window.
          all: series(recent, -2, -600),
          large: series([trade(300, { wallet: 'WhaleWallet', usd: 5000 })], 400, 0),
        },
      },
    };
    const n = await note(liveConfig, buffer);
    expect(text(n)).toContain('among trades above $1K only, the data holds 1 buy trade');
    expect(text(n)).toContain('These trades above $1K do not cover the whole window');
    expect(n?.evidence.some((i) => i.value === 'WhaleWallet')).toBe(true);
    const bought = n?.evidence.find((i) => i.label.startsWith('Buy volume before publication'));
    expect(bought?.value).toBe(5000);
  });

  it('never lets a covered series with no trade in the window hide the trades of the other series', async () => {
    const some = Array.from({ length: 47 }, (_, i) => trade(20 + i * 10, { usd: 5 + (i % 7) }));
    const buffer: BufferState = {
      pools: {
        [POOL]: {
          mint: MINT,
          // All trades reach only part of the window; the large series covers it and holds nothing.
          all: series(some, 500, 0),
          large: series([], 2 * WINDOW + 60, -60),
        },
      },
    };
    const n = await note(liveConfig, buffer);
    expect(text(n)).toContain('among all trades, the data holds');
    expect(text(n)).toContain('These trades do not cover the whole window');
    expect(text(n)).not.toContain('The data holds no trade');
    expect(n?.summary?.[0]).toMatchObject({ series: 'all', empty: false });
    expect(n?.summary?.[0]?.minTrade).toBeUndefined();
  });

  it('stores no figure and says no data for a window the trade data starts after', async () => {
    const n = await note(liveConfig, empty, { candles, trades: recent, large: recent });
    const figures = n?.evidence.filter((i) =>
      /^(Buy|Sell) volume|^Number of (buy|sell) trades|^Number of wallets/.test(i.label),
    );
    expect(figures).toEqual([]);
    const [pool] = n?.summary ?? [];
    expect(pool).toMatchObject({ empty: true, dataFor: 'none' });
    expect(n?.evidence.some((i) => i.id === pool?.dataStart)).toBe(true);
    expect(n && noFlowLine(n)).toBe('No data for the window');
    expect(text(n)).not.toMatch(/no trades? (in|above)/i);
  });

  it('says no trades only of a window the data covers, and stores that zero', async () => {
    const all = await note(liveConfig, empty, { candles, trades: [] });
    expect(all?.summary?.[0]).toMatchObject({ empty: true, dataFor: 'whole' });
    expect(all?.evidence.find((i) => i.label.startsWith('Buy volume'))?.value).toBe(0);
    expect(all && noFlowLine(all)).toBe('No trades in the window');
    const buffer: BufferState = {
      pools: { [POOL]: { mint: MINT, large: series([], 2 * WINDOW + 60, -60) } },
    };
    const large = await note(liveConfig, buffer);
    expect(large && noFlowLine(large)).toBe('No trades above $1K in the window');
    if (all?.summary && large?.summary) {
      const mixed = {
        summary: [...all.summary, ...large.summary],
        evidence: [...large.evidence, ...all.evidence],
      };
      expect(noFlowLine(mixed)).toBe('No trades above $1K in the window');
    }
  });

  it('says that only trades above the threshold are missing when the large series is empty', async () => {
    const buffer: BufferState = {
      pools: { [POOL]: { mint: MINT, large: series([], 2 * WINDOW + 60, -60) } },
    };
    const n = await note(liveConfig, buffer);
    expect(text(n)).toContain('The data holds no trade above $1K of the pool');
    expect(text(n)).toContain('It does not cover smaller trades.');
    expect(text(n)).not.toContain('The data holds no trade of the pool');
    const [pool] = n?.summary ?? [];
    const min = n?.evidence.find((i) => i.id === pool?.minTrade);
    expect(pool).toMatchObject({ series: 'large', empty: true });
    expect(min?.value).toBe(liveConfig.prenews.largeTradeUsd);
    expect(checkGrounding(n?.draft ?? { headline: '', sentences: [] }, n?.evidence ?? [])).toEqual({
      ok: true,
    });
  });

  it('reads every trade the route returned at arrival, even ones older than the buffer span', async () => {
    // The JUP shape: a full page reaching back far beyond the span, the window long before "now".
    const inWindow = Array.from({ length: 35 }, (_, i) => trade(20 + i * 15, { usd: 300 }));
    const before = Array.from({ length: 5 }, (_, i) => trade(1100 + i, { usd: 50 }));
    const after = Array.from({ length: 260 }, (_, i) => trade(-60 - i * 60, { usd: 20 }));
    const n = await note(
      liveConfig,
      empty,
      { trades: [...inWindow, ...before, ...after] },
      event,
      undefined,
      creditsSigner,
      T + 5 * 3600 * SEC,
    );
    expect(text(n)).toContain('the data holds 35 buy trades');
    expect(text(n)).not.toContain('The data holds no trade');
  });

  it('uses the singular for a count of one', async () => {
    const one: BufferState = {
      pools: {
        [POOL]: {
          mint: MINT,
          all: series([trade(100, { wallet: 'OnlyWallet', usd: 140 })], 2 * WINDOW + 60, -60),
        },
      },
    };
    const out = text(await note(liveConfig, one));
    expect(out).toContain('among all trades, the data holds 1 buy trade worth');
    expect(out).toContain('0 sell trades');
    expect(out).toContain('made by 1 wallet.');
    expect(out).toContain('made by 0 wallets.');
  });

  it('writes no note when no pool has trade data, and says why', async () => {
    const reasons: string[] = [];
    expect(
      await note(liveConfig, empty, { noTrades: true }, event, (r) => reasons.push(r)),
    ).toBeNull();
    expect(reasons).toEqual([`no pool of ${event.symbol} holds trades that could be read`]);
  });

  it('never counts a recording as a complete window, even a full page that spans it', async () => {
    const n = await note(demoConfig, empty, { trades: spanning, candles });
    const flag = n?.evidence.find((i) => i.label.startsWith('Data covers the whole window'));
    expect(flag?.value).toBe('no');
    expect(text(n)).toContain('never counted as a complete window');
  });
});

// #171: a wallet that sold as much as it bought is not shown as a buyer before publication.
describe('Who knew note: a buffer that ends before the publication (issue 247)', () => {
  /** The URANUS shape: the last poll ended 24 seconds before the publication, the window starts long before it. */
  const endsEarly: BufferState = {
    pools: { [POOL]: { mint: MINT, all: series(trades, 2 * WINDOW + 60, 24) } },
  };

  it('reads the route again at arrival and covers the window the buffer stopped short of', async () => {
    const n = await note(liveConfig, endsEarly, { candles, trades });
    expect(text(n)).toContain('The trade data covers the whole window.');
    expect(text(n)).not.toContain('The data ends');
    expect(n?.summary?.[0]?.dataEnd).toBeUndefined();
  });

  it.each([
    [
      'the fresh read ends before the publication too',
      { candles, trades },
      T + 10 * SEC,
      '11:59:40 UTC, 20 s',
    ],
    ['the route cannot be read again', { candles, noTrades: true }, NOW, '11:59:36 UTC, 24 s'],
  ])(
    'says when the data ends and how long before the publication, when %s',
    async (_name, data, now, ends) => {
      const n = await note(liveConfig, endsEarly, data, event, undefined, creditsSigner, now);
      expect(text(n)).toContain(
        `do not cover the whole window, so the figures describe part of it. The data ends at ${ends} before publication.`,
      );
      const end = n?.evidence.find((i) => i.id === n.summary?.[0]?.dataEnd);
      expect(end?.value).toBe(`at ${ends} before publication`);
      expect(n?.evidence.some((i) => i.label.includes(`partial: data ends at ${ends}`))).toBe(true);
      expect(
        checkGrounding(n?.draft ?? { headline: '', sentences: [] }, n?.evidence ?? []),
      ).toEqual({ ok: true });
    },
  );
});

describe('Who knew note: a wallet that bought and sold in the window', () => {
  const both: BufferState = {
    pools: {
      [POOL]: {
        mint: MINT,
        all: series(
          [
            trade(300, { wallet: 'BotWallet', usd: 9000, txHash: 'BotBuy' }),
            trade(250, { wallet: 'BotWallet', kind: 'sell', usd: 9500 }),
            trade(200, { wallet: 'NetWallet', usd: 5000, txHash: 'NetBuy' }),
            trade(150, { wallet: 'NetWallet', kind: 'sell', usd: 1000 }),
          ],
          2 * WINDOW + 60,
          -60,
        ),
      },
    },
  };
  const second = { ...event, newsId: 4243, publishedAt: event.publishedAt };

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
    const notes = [await note(liveConfig, both), await note(liveConfig, both, undefined, second)];
    const found = notes.flatMap((n) => (n ? [n] : []));
    const report = repeatEarlyBuyers(found, { maxWindows: 5, minBuyUsd: 100 });
    expect(report.buyers.map((b) => b.wallet)).toEqual(['NetWallet']);
    expect(report.buyers[0]?.events.map((e) => [e.soldUsd, e.soldCount])).toEqual([
      [1000, 1],
      [1000, 1],
    ]);
    const words = repeatMarkdown(report, { coingeckoUrl: 'https://cg.test' });
    expect(words).toContain('sold $1K in 1 sell trade');
    expect(words).not.toContain('BotWallet');
  });
});
