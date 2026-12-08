import { describe, expect, it } from 'vitest';
import type { NewsEvent } from '../arrival/event.ts';
import { checkGrounding, toPlainText } from '../note/index.ts';
import { evidenceById } from '../note/placeholders.ts';
import type { BufferState } from '../prenews/index.ts';
import { SEC, series, T, trade } from '../prenews/testing.ts';
import { type BuildDeps, finish, prepare } from './build.ts';
import { whoKnewNoteSchema } from './model.ts';
import { candle, demoConfig, event, fakeCoingecko, liveConfig, MINT, POOL } from './testing.ts';

const WINDOW = 600;
const NOW = T + 10 * 60 * SEC;

/** What a reader must never be told: nothing here accuses a wallet. */
const ACCUSATION = /insider|front.?run|illegal|fraud|cheat|scam|leak|tipped|manipulat|guilty|knew/i;

const trades = [
  trade(300, { wallet: 'BigBuyerWallet', usd: 9000, txHash: 'BigBuyerTx' }),
  trade(200, { wallet: 'SmallBuyerWallet', usd: 50, txHash: 'SmallBuyerTx' }),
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

async function note(
  config: typeof liveConfig,
  buffer: BufferState,
  data: Data = { candles },
  about: NewsEvent = event,
  onSkip?: (reason: string) => void,
) {
  const source = fakeCoingecko(config, data);
  const deps: BuildDeps = { config, source, warn: () => undefined, now: () => NOW };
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
    expect(none?.evidence.some((i) => i.label.includes('after publication'))).toBe(false);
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
      ['do not cover', 'Before publication the data holds', 'baseline'],
    ],
    [
      'a busy pool: a full page of recent trades holds none of the window, in one line',
      empty,
      { trades: recent, large: recent },
      ['The data holds no trade of the pool', 'These trades do not cover the whole window.'],
      ['The trade data covers the whole window', 'Before publication the data holds'],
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
    expect(text(n)).toContain('large buy trade');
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
    expect(text(n)).toContain('large buy trade');
    expect(text(n)).toContain('These trades do not cover the whole window');
    expect(n?.evidence.some((i) => i.value === 'WhaleWallet')).toBe(true);
    const bought = n?.evidence.find((i) => i.label.startsWith('Buy volume before publication'));
    expect(bought?.value).toBe(5000);
  });

  it('uses the singular for a count of one', async () => {
    const one: BufferState = {
      pools: {
        [POOL]: {
          mint: MINT,
          all: series([trade(100, { wallet: 'OnlyWallet', usd: 40 })], 2 * WINDOW + 60, -60),
        },
      },
    };
    const out = text(await note(liveConfig, one));
    expect(out).toContain('holds 1 buy trade worth');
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
