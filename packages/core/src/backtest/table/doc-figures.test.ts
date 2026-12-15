import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../../../../', import.meta.url);
const doc = readFileSync(new URL('docs/backtest.md', root), 'utf8');
const results = JSON.parse(readFileSync(new URL('backtest/results.json', root), 'utf8'));

type Rate = { hits: number; n: number; rate: number; low: number; high: number };
const pct = (share: number) => `${(share * 100).toFixed(2)}%`;
const num = (share: number) => (share * 100).toFixed(2);
const points = (share: number) => `+${(share * 100).toFixed(2)}`;

/** The table row of the doc that starts with `start`. */
function row(start: string): string {
  const line = doc.split('\n').find((text) => text.startsWith(start));
  if (!line) throw new Error(`docs/backtest.md has no row starting with ${start}`);
  return line;
}

describe('the held-out figures of docs/backtest.md', () => {
  for (const [label, key] of [
    ['| Size (flat / small / large)', 'size'],
    ['| Risk (crash / no crash)', 'risk'],
  ] as const) {
    it(`state the ${key} call as backtest/results.json has it`, () => {
      const call = results.asOf[key];
      const rate: Rate = call.rate;
      expect(row(label)).toBe(
        `${label} | ${pct(rate.rate)} (${num(rate.low)} to ${num(rate.high)}) | ${pct(call.majority.rate)} (\`${call.majority.class}\`) | ${pct(call.heldOutMajority.rate)} (\`${call.heldOutMajority.class}\`) | ${pct(call.coinFlip)} | ${points(call.gain)} | ${points(call.gainLow)} | ${rate.n} |`,
      );
    });
  }

  it('state the direction precision at each coverage as backtest/results.json has it', () => {
    for (const { coverage, rate } of results.asOf.continuation.atCoverage as {
      coverage: number;
      rate: Rate;
    }[]) {
      expect(row(`| ${Math.round(coverage * 100)}% |`)).toBe(
        `| ${Math.round(coverage * 100)}% | ${pct(rate.rate)} | ${num(rate.low)} to ${num(rate.high)} | ${rate.n} |`,
      );
    }
  });
});
