import { describe, expect, it } from 'vitest';
import type { Evidence } from '../../data-model.ts';
import { config } from '../../testing/grade.ts';
import { withTwoDecimalHeldOutRates } from './held-out-rates.ts';

const results = config.grade.results;
const SIZE_RATE = 'Hit rate of the size call in the held-out backtest';
const SIZE_GUESS = 'Best blind guess for the size call in the held-out backtest';
const RISK_RATE = 'Hit rate of the risk call in the held-out backtest';

const item = (id: string, label: string, value: number | string): Evidence => ({
  id,
  kind: 'track_record',
  label,
  value,
  unit: 'pct',
  source: {
    provider: 'backtest',
    url: 'https://movers.angler.network/grades',
    endpoint: 'backtest/results.json',
    fetchedAt: '2026-12-13T18:58:32.000Z',
  },
});

const storedValue = (note: { evidence: Evidence[] }, label: string) =>
  note.evidence.find((found) => found.label === label)?.value;

describe('the held-out rates of a stored note', () => {
  it('read with the two decimals of the results file when stored with one', () => {
    const note = {
      evidence: [
        item('e1', SIZE_RATE, 57.6),
        item('e2', SIZE_GUESS, 46.3),
        item('e3', RISK_RATE, 88.6),
      ],
    };
    const read = withTwoDecimalHeldOutRates(note, results);
    // 570 of 989, the best simple guess 458 of 989, and 876 of 989.
    expect(storedValue(read, SIZE_RATE)).toBe(57.63);
    expect(storedValue(read, SIZE_GUESS)).toBe(46.31);
    expect(storedValue(read, RISK_RATE)).toBe(88.57);
  });

  it('keeps a note already stored with two decimals as it is', () => {
    const note = { evidence: [item('e1', SIZE_RATE, 57.63)] };
    expect(withTwoDecimalHeldOutRates(note, results)).toBe(note);
  });

  it('keeps a value that is not the figure of this results file', () => {
    const note = { evidence: [item('e1', SIZE_RATE, 56.3)] };
    expect(storedValue(withTwoDecimalHeldOutRates(note, results), SIZE_RATE)).toBe(56.3);
  });

  it('leaves an item of another kind or label alone', () => {
    const other = { ...item('e1', SIZE_RATE, 57.6), kind: 'price' as const };
    const count = item('e2', 'Past moves the model had not seen', 989);
    const note = { evidence: [other, count] };
    expect(withTwoDecimalHeldOutRates(note, results)).toBe(note);
  });
});
