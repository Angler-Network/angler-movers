import { describe, expect, it } from 'vitest';
import type { FeatureRow } from '../backtest/model/features.ts';
import { figureOf } from './call-figures.ts';

const row = (asOf: Partial<FeatureRow['asOf']> = {}): FeatureRow =>
  ({
    window: '6h',
    moveDirection: 'up',
    trades: null,
    asOf: {
      changePct: { h1: 3, h6: 40, h24: 50 },
      volumeUsd: { h1: 1000, h6: 5000, h24: 20_000 },
      volumeUsdPrior24h: 8000,
      volatilityPct: { h1: 1, h6: 2 },
      activeCandles: { h1: 6, h24: 100 },
      ...asOf,
    },
  }) as FeatureRow;

describe('figureOf', () => {
  it.each([
    ['a ratio of two volumes', 'volumeShare1h', 2],
    ['a trend between two days of volume', 'logVolumeTrend', 2],
    ['a change against its volatility', 'changeOverVolatility', 2],
    ['a single volume', 'logVolume1h', 1],
  ])('names %s with every figure it is computed from', (_, feature, count) => {
    const figure = figureOf(feature, row(), 300);
    expect(figure?.items).toHaveLength(count);
    const ids = figure?.items.map((_item, i) => `e${i + 1}`) ?? [];
    const text = figure?.phrase(ids) ?? '';
    for (const id of ids) expect(text).toContain(`{${id}}`);
    expect(text.replace(/\{e\d+\}/g, '')).not.toMatch(/\d/);
  });

  it("says that the change and the volumes come from the pool's candles", () => {
    for (const feature of ['logPace', 'changeOverVolatility', 'logVolume1h', 'logVolumeTrend']) {
      const figure = figureOf(feature, row(), 300);
      expect(figure?.phrase(['e1', 'e2'])).toContain("in the pool's candles");
      for (const item of figure?.items ?? []) {
        if (item.kind !== 'ohlcv') expect(item.label).toContain('from its candles');
      }
    }
  });

  it('does not name a trend or a ratio when one of its figures is missing', () => {
    expect(figureOf('logVolumeTrend', row({ volumeUsdPrior24h: null }), 300)).toBeUndefined();
    expect(
      figureOf('volumeShare1h', row({ volumeUsd: { h1: 1, h6: 1, h24: null } }), 300),
    ).toBeUndefined();
  });

  it('counts the candles of an hour and a day from the candle size, not from a fixed number', () => {
    expect(figureOf('activeShare1h', row(), 300)?.items[0]?.label).toContain('12 of the last');
    expect(figureOf('activeShare1h', row(), 900)?.items[0]?.label).toContain('4 of the last');
    expect(figureOf('activeShare24h', row(), 300)?.items[0]?.label).toContain('288 of the last');
  });

  it('says what the volatility is computed from, with the candle size of the config', () => {
    for (const [candleSec, size] of [
      [300, '5-minute'],
      [900, '15-minute'],
    ] as const) {
      const label = figureOf('logVolatility6h', row(), candleSec)?.items[0]?.label;
      expect(label).toContain(`${size} close returns`);
      expect(label).toContain('no trade counted as no change');
    }
  });

  it('names no flag, constant or feature of the trades', () => {
    for (const feature of [
      'moveUp',
      'logWindowHours',
      'sinceOpen',
      'flowImbalance',
      'constructor',
    ]) {
      expect(figureOf(feature, row(), 300)).toBeUndefined();
    }
  });
});
