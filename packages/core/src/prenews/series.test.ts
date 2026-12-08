import { describe, expect, it } from 'vitest';
import { observe, type SeriesRules } from './series.ts';
import { SEC, T, trade } from './testing.ts';

const rules: SeriesRules = {
  lookbackMs: 86_400 * SEC,
  pageMax: 3,
  resolutionMs: SEC,
  spanMs: 3600 * SEC,
};
const endpoint = '/trades';
const fetched = (trades: ReturnType<typeof trade>[], atSec: number) => ({
  trades,
  at: T + atSec * SEC,
  endpoint,
});

describe('observe', () => {
  it('trusts a short page back to the lookback: a quiet pool has no older trade', () => {
    const result = observe(undefined, fetched([trade(-10)], 0), {
      ...rules,
      spanMs: 100_000 * SEC,
    });
    expect(result.from).toBe(T - rules.lookbackMs);
    expect(result.to).toBe(T);
  });

  it('trusts a full page only from just after its oldest trade', () => {
    const oldest = trade(500);
    const page = [trade(100), trade(300), oldest];
    const result = observe(undefined, fetched(page, 0), rules);
    expect(result.from).toBe(oldest.at + SEC);
  });

  it('merges by transaction hash and keeps the trades sorted', () => {
    const a = trade(300);
    const b = trade(200);
    const c = trade(100);
    const first = observe(undefined, fetched([b, a], 0), rules);
    const second = observe(first, fetched([c, b], 120), rules);
    expect(second.trades.map((t) => t.txHash)).toEqual([a.txHash, b.txHash, c.txHash]);
    expect(second.from).toBe(T + 120 * SEC - rules.spanMs);
  });

  it('starts again after a hole: a full page that does not reach the previous poll', () => {
    const old = trade(1000);
    const first = observe(undefined, fetched([old], 0), rules);
    const page = [trade(-100), trade(-110), trade(-120)];
    const second = observe(first, fetched(page, 600), rules);
    expect(second.from).toBe(Math.min(...page.map((t) => t.at)) + SEC);
    expect(second.trades.map((t) => t.txHash)).not.toContain(old.txHash);
  });

  it('keeps two swaps that share a transaction hash', () => {
    const a = trade(100);
    const b = { ...trade(100), txHash: a.txHash };
    expect(observe(undefined, fetched([a, b], 0), rules).trades).toHaveLength(2);
  });

  it('a short page after a gap longer than the lookback restarts the series', () => {
    const long = { ...rules, spanMs: 1_000_000 * SEC };
    const first = observe(undefined, fetched([trade(100)], 0), long);
    const day = rules.lookbackMs / SEC;
    const later = fetched([trade(-(day + 3600))], day + 7200);
    const second = observe(first, later, long);
    expect(second.from).toBe(later.at - rules.lookbackMs);
    expect(second.trades).toHaveLength(1);
  });

  it('a short page after a gap inside the lookback keeps the whole range', () => {
    const long = { ...rules, spanMs: 1_000_000 * SEC };
    const first = observe(undefined, fetched([trade(100)], 0), long);
    const second = observe(first, fetched([], 7200), long);
    expect(second.from).toBe(first.from);
    expect(second.trades).toHaveLength(1);
  });

  it('drops trades older than the span and moves the start up to it', () => {
    const old = trade(7000);
    const fresh = trade(10);
    const first = observe(undefined, fetched([old], 0), { ...rules, spanMs: 100_000 * SEC });
    const second = observe(first, fetched([fresh], 0), rules);
    expect(second.trades).toEqual([fresh]);
    expect(second.from).toBe(T - rules.spanMs);
  });
});
