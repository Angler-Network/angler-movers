import { describe, expect, it } from 'vitest';
import { coverageLines } from './coverage.ts';

const live = { intervalSec: 300, demo: false };

describe('the coverage lines of the hero', () => {
  it('names the watched counts of the status line and keeps on demand apart', () => {
    const lines = coverageLines({ tokensWatched: 20, poolsWatched: 35 }, live);
    expect(lines.watched).toBe(
      'Watched all the time: 20 tokens, checked for moves every 5 minutes, and the trades of 35 pools, kept for the news.',
    );
    expect(lines.onDemand).toMatch(/^On demand: any other Solana token/);
  });

  it('never claims every token', () => {
    for (const status of [{ tokensWatched: 1, poolsWatched: 1 }, { poolsWatched: 0 }]) {
      const { watched, onDemand } = coverageLines(status, live);
      expect(`${watched} ${onDemand}`).not.toMatch(/every Solana token|all Solana tokens/i);
    }
  });

  it('names no count when the status line has none', () => {
    expect(coverageLines({ poolsWatched: 0 }, live).watched).not.toMatch(/\d+ (tokens|pools)/);
    expect(
      coverageLines({ tokensWatched: 20, poolsWatched: 35 }, { ...live, demo: true }).watched,
    ).toBe('Watched: in demo mode, only the tokens of the recorded data.');
  });
});
