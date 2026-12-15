import { describe, expect, it } from 'vitest';
import { NO_BOT_RULES, series, T, trade, WINDOW_SEC } from '../../testing/prenews.ts';
import { analyzeFlow } from './analyze.ts';

const options = { windowSec: WINDOW_SEC, topBuyers: 2, minBuyUsd: 0, ...NO_BOT_RULES };
const run = (
  trades: ReturnType<typeof trade>[],
  reachSec: number,
  toSec = 0,
  minBuyUsd = options.minBuyUsd,
) => analyzeFlow(series(trades, reachSec, toSec), T, { ...options, minBuyUsd });

describe('analyzeFlow', () => {
  it('includes the start of the window and leaves out the publication time', () => {
    const result = run(
      [
        trade(0, { usd: 1 }),
        trade(1, { usd: 10 }),
        trade(WINDOW_SEC, { usd: 100 }),
        trade(WINDOW_SEC + 1, { usd: 1000 }),
      ],
      3 * WINDOW_SEC,
    );
    expect(result.window.buyUsd).toBe(110);
    expect(result.window.buyCount).toBe(2);
    expect(result.baseline.buyUsd).toBe(1000);
  });

  it('puts a trade at the start of the baseline in the baseline, and an older one in neither', () => {
    const result = run(
      [trade(2 * WINDOW_SEC, { usd: 5 }), trade(2 * WINDOW_SEC + 1, { usd: 7 })],
      3 * WINDOW_SEC,
    );
    expect(result.baseline.buyUsd).toBe(5);
    expect(result.window.buyCount + result.baseline.buyCount).toBe(1);
  });

  it('drops anomalous trades from every figure and from the covered window', () => {
    const result = run(
      [
        trade(10, { usd: 50 }),
        trade(5, { usd: 9999, anomalous: true }),
        trade(1200, { anomalous: true }),
      ],
      3 * WINDOW_SEC,
    );
    expect(result.window.buyUsd).toBe(50);
    expect(result.window.buyCount).toBe(1);
    expect(result.baseline.buyCount).toBe(0);
    expect(result.coverage.firstTradeAt).toBe(T - 10_000);
    expect(result.coverage.lastTradeAt).toBe(T - 10_000);
  });

  it('measures buys, sells, wallets and the largest buyers of the window', () => {
    const result = run(
      [
        trade(100, { wallet: 'A', usd: 30, txHash: 'a-small' }),
        trade(90, { wallet: 'A', usd: 80, txHash: 'a-big' }),
        trade(80, { wallet: 'B', usd: 60, txHash: 'b' }),
        trade(70, { wallet: 'C', usd: 5, txHash: 'c' }),
        trade(60, { wallet: 'A', kind: 'sell', usd: 40 }),
        trade(50, { wallet: 'D', kind: 'sell', usd: 10 }),
      ],
      3 * WINDOW_SEC,
    );
    expect(result.window).toMatchObject({
      buyUsd: 175,
      sellUsd: 50,
      buyCount: 4,
      sellCount: 2,
      wallets: 4,
    });
    expect(result.window.largestBuyers).toMatchObject([
      { wallet: 'A', usd: 110, txHash: 'a-big', txUsd: 80, soldUsd: 40, soldCount: 1 },
      { wallet: 'B', usd: 60, txHash: 'b', txUsd: 60, soldUsd: 0, soldCount: 0 },
    ]);
  });

  // #171: a wallet that sold as much as it bought is no buyer, and keeps both figures.
  it('lists a wallet that sold as much as it bought, or more, apart from the buyers', () => {
    const result = run(
      [
        trade(100, { wallet: 'Bot', usd: 60, txHash: 'bot-1' }),
        trade(95, { wallet: 'Bot', usd: 40, txHash: 'bot-2' }),
        trade(90, { wallet: 'Bot', kind: 'sell', usd: 70 }),
        trade(85, { wallet: 'Bot', kind: 'sell', usd: 45 }),
        trade(80, { wallet: 'Even', usd: 50 }),
        trade(75, { wallet: 'Even', kind: 'sell', usd: 50 }),
        trade(70, { wallet: 'Net', usd: 90 }),
        trade(65, { wallet: 'Net', kind: 'sell', usd: 20 }),
      ],
      3 * WINDOW_SEC,
    );
    expect(result.window.largestBuyers.map(({ wallet, soldUsd }) => [wallet, soldUsd])).toEqual([
      ['Net', 20],
    ]);
    expect(
      result.window.boughtAndSold.map(({ wallet, usd, soldUsd, soldCount }) => [
        wallet,
        usd,
        soldUsd,
        soldCount,
      ]),
    ).toEqual([
      ['Bot', 100, 115, 2],
      ['Even', 50, 50, 1],
    ]);
    expect(result.window).toMatchObject({ buyUsd: 240, sellUsd: 185 });
  });

  it('lists no wallet below the minimum as a buyer, and still counts its trades in the volume', () => {
    const result = run(
      [
        trade(100, { wallet: 'Dust', usd: 0.66 }),
        trade(90, { wallet: 'Dust', usd: 0.34 }),
        trade(80, { wallet: 'Whale', usd: 60 }),
        trade(70, { wallet: 'Whale', usd: 50 }),
      ],
      3 * WINDOW_SEC,
      0,
      100,
    );
    expect(result.window.largestBuyers.map((buyer) => buyer.wallet)).toEqual(['Whale']);
    expect(result.window).toMatchObject({ buyUsd: 111, buyCount: 4, wallets: 2 });
    const quiet = run([trade(100, { wallet: 'Dust', usd: 0.66 })], 3 * WINDOW_SEC, 0, 100);
    expect(quiet.window.largestBuyers).toEqual([]);
  });

  it('counts a trade with no wallet in the volume but not in the wallets', () => {
    const result = run(
      [trade(10, { wallet: null, usd: 20 }), trade(20, { wallet: 'A', usd: 5 })],
      3 * WINDOW_SEC,
    );
    expect(result.window.buyUsd).toBe(25);
    expect(result.window.wallets).toBe(1);
    expect(result.window.largestBuyers.map((buyer) => buyer.wallet)).toEqual(['A']);
  });

  it('keeps the baseline apart so the two periods can be compared', () => {
    const result = run(
      [
        trade(100, { usd: 500 }),
        trade(WINDOW_SEC + 100, { usd: 20 }),
        trade(WINDOW_SEC + 200, { usd: 30 }),
      ],
      3 * WINDOW_SEC,
    );
    expect(result.window.buyUsd).toBe(500);
    expect(result.baseline).toMatchObject({ buyUsd: 50, buyCount: 2 });
  });

  describe('coverage', () => {
    it('is complete when the data reaches the start of the baseline and the publication', () => {
      const { coverage } = run([trade(10)], 2 * WINDOW_SEC);
      expect(coverage).toMatchObject({ windowCovered: true, baselineCovered: true });
    });

    it('flags a baseline the data does not reach, and keeps the window', () => {
      const { coverage } = run([trade(10)], 2 * WINDOW_SEC - 1);
      expect(coverage).toMatchObject({ windowCovered: true, baselineCovered: false });
    });

    it('flags a window the data does not reach', () => {
      const { coverage } = run([trade(10)], WINDOW_SEC - 1);
      expect(coverage).toMatchObject({ windowCovered: false, baselineCovered: false });
    });

    it('flags data that stops before the publication', () => {
      const { coverage } = run([trade(500)], 3 * WINDOW_SEC, 60);
      expect(coverage).toMatchObject({ windowCovered: false, baselineCovered: false });
    });

    it('reports the first and last trade used, and none when nothing falls in the periods', () => {
      const used = run([trade(1100), trade(30), trade(900), trade(5000)], 10_000).coverage;
      expect([used.firstTradeAt, used.lastTradeAt]).toEqual([T - 1_100_000, T - 30_000]);
      const none = run([trade(5000)], 10_000).coverage;
      expect([none.firstTradeAt, none.lastTradeAt]).toEqual([null, null]);
    });
  });
});

describe('analyzeFlow: the floor and the automated wallets (#351)', () => {
  const rules = (over: Partial<typeof options> = {}) => ({ ...options, ...over });

  it('raises the floor with the buys of the pool, and states the floor it used', () => {
    const trades = [
      trade(100, { wallet: 'Whale', usd: 9000 }),
      trade(90, { wallet: 'Small', usd: 150 }),
    ];
    const result = analyzeFlow(
      series(trades, 3 * WINDOW_SEC),
      T,
      rules({ minBuyUsd: 100, minBuyShare: 0.02 }),
    );
    expect(result.window.minBuyUsd).toBeCloseTo(183, 5);
    expect(result.window.largestBuyers.map((b) => b.wallet)).toEqual(['Whale']);
    const flat = analyzeFlow(series(trades, 3 * WINDOW_SEC), T, rules({ minBuyUsd: 100 }));
    expect(flat.window.largestBuyers.map((b) => b.wallet)).toEqual(['Whale', 'Small']);
  });

  it.each([
    [
      'trades a minute',
      Array.from({ length: 60 }, (_, i) => trade(500 - i * 5, { wallet: 'Bot', usd: 7 + i })),
      'many trades a minute',
    ],
    [
      'buys and sells in the window',
      [
        ...Array.from({ length: 3 }, (_, i) => trade(500 - i * 40, { wallet: 'Bot', usd: 20 + i })),
        ...Array.from({ length: 3 }, (_, i) =>
          trade(300 - i * 40, { wallet: 'Bot', kind: 'sell' as const, usd: 15 + i }),
        ),
      ],
      'buys and sells in the window',
    ],
    [
      'equal amounts',
      Array.from({ length: 5 }, (_, i) => trade(500 - i * 40, { wallet: 'Bot', usd: 25 })),
      'equal amounts',
    ],
  ])(
    'tags a signer whose own trades show %s, and lists it after a wallet whose trades show nothing',
    (_name, botTrades, sign) => {
      const quiet = trade(50, { wallet: 'Quiet', usd: 1 });
      const result = analyzeFlow(
        series([...botTrades, quiet], 3 * WINDOW_SEC),
        T,
        rules({ bot: { perMinute: 5, sideTrades: 3, equalAmounts: 5 } }),
      );
      const [first, second] = result.window.largestBuyers;
      expect([first?.wallet, first?.signs]).toEqual(['Quiet', []]);
      expect(second?.wallet).toBe('Bot');
      expect(second?.signs).toContain(sign);
    },
  );
});
