import { describe, expect, it } from 'vitest';
import type { RepeatEvent } from './repeat-schema.ts';
import { walletTrackRecords } from './track-record.ts';

const RULES = { minRateNotes: 3, makerQuantile: 0.9 };

let seq = 0;
function event(over: Partial<RepeatEvent> & { mint?: string }): RepeatEvent {
  seq += 1;
  return {
    noteId: `n${seq}`,
    newsId: seq,
    newsTitle: `News ${seq}`,
    newsUrl: `https://example.com/${seq}`,
    symbol: 'TKN',
    mint: 'MintA',
    publishedAt: new Date(Date.UTC(2026, 11, 1, 0, seq)).toISOString(),
    usd: 1_000,
    usdSources: [],
    tx: `tx${seq}`,
    txUsd: 500,
    txUrl: 'https://example.com/tx',
    largeTradesOnly: false,
    signerOnly: false,
    window: '2026-12-01T00:00:00.000Z to 2026-12-01T00:15:00.000Z',
    covered: true,
    demo: false,
    earlier: false,
    ...over,
  };
}

const wallets = (entries: Record<string, RepeatEvent[]>) =>
  new Map(
    Object.entries(entries).map(([wallet, events]) => [
      wallet,
      { walletUrl: `https://example.com/${wallet}`, events },
    ]),
  );

describe('wallet track record', () => {
  it('counts the notes where the price rose after a net buy, and shows the rate from three notes', () => {
    const { wallets: list } = walletTrackRecords(
      {
        byWallet: wallets({
          a: [1, 2, -1, 3].map((pct) => event({ priceAfterPct: pct })),
          b: [4, -2].map((pct) => event({ priceAfterPct: pct })),
        }),
      },
      RULES,
    );
    const a = list.find((w) => w.wallet === 'a');
    const b = list.find((w) => w.wallet === 'b');
    expect([a?.n, a?.k, a?.rate]).toEqual([4, 3, 0.75]);
    expect([b?.n, b?.k, b?.rate]).toEqual([2, 1, null]);
  });

  it('leaves out a note with no complete price after, and a note where the wallet was not a net buyer', () => {
    const { wallets: list } = walletTrackRecords(
      {
        byWallet: wallets({
          a: [
            event({ priceAfterPct: 5 }),
            event({}),
            event({ priceAfterPct: 7, usd: 300, soldUsd: 300 }),
            event({ priceAfterPct: 0 }),
          ],
        }),
      },
      RULES,
    );
    expect(list).toHaveLength(1);
    expect([list[0]?.n, list[0]?.k, list[0]?.uncounted]).toEqual([2, 1, 2]);
  });

  it('lists a wallet with no counted note nowhere', () => {
    const { wallets: list } = walletTrackRecords(
      { byWallet: wallets({ a: [event({}), event({})] }) },
      RULES,
    );
    expect(list).toEqual([]);
  });

  it('ranks by rate, then by the number of notes, and puts wallets with no rate last', () => {
    const rose = (count: number) =>
      Array.from({ length: count }, () => event({ priceAfterPct: 1 }));
    const { wallets: list } = walletTrackRecords(
      {
        byWallet: wallets({
          few: rose(3),
          many: rose(5),
          half: [1, -1, 1, -1].map((pct) => event({ priceAfterPct: pct })),
          small: rose(2),
        }),
      },
      RULES,
    );
    expect(list.map((w) => w.wallet)).toEqual(['many', 'few', 'half', 'small']);
  });

  it('marks a wallet before many tokens, or with a high sold share, as a likely market maker', () => {
    const plain = (name: string) => [
      name,
      [event({ priceAfterPct: 1, mint: `M-${name}`, soldUsd: 10 })],
    ];
    const entries = Object.fromEntries([
      ...Array.from({ length: 9 }, (_, i) => plain(`w${i}`)),
      // Eight tokens against one for the others: far above the quantile of the tokens.
      [
        'wide',
        Array.from({ length: 8 }, (_, i) =>
          event({ priceAfterPct: 1, mint: `W${i}`, soldUsd: 10 }),
        ),
      ],
    ]);
    const { wallets: list, cuts } = walletTrackRecords({ byWallet: wallets(entries) }, RULES);
    expect(cuts.tokenCount).toBeGreaterThanOrEqual(2);
    expect(list.find((w) => w.wallet === 'wide')?.likelyMarketMaker).toBe(true);
    expect(list.filter((w) => w.likelyMarketMaker).map((w) => w.wallet)).toEqual(['wide']);

    const selling = walletTrackRecords(
      {
        byWallet: wallets({
          ...Object.fromEntries(
            Array.from({ length: 9 }, (_, i) => [
              `q${i}`,
              [event({ priceAfterPct: 1, soldUsd: 10 })],
            ]),
          ),
          both: [event({ priceAfterPct: 1, soldUsd: 900 })],
        }),
      },
      RULES,
    );
    expect(selling.wallets.filter((w) => w.likelyMarketMaker).map((w) => w.wallet)).toEqual([
      'both',
    ]);
  });
});
