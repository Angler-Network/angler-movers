import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.ts';
import { flowFirst, hasFlow, type PoolSummary } from './note-schema.ts';

const pool = (empty: boolean) => ({ empty }) as PoolSummary;
const note = (id: string, summary?: PoolSummary[]) => ({ id, summary });

// #177: the first notes a visitor sees must show a flow, not an empty pool.
describe('the order of the Who knew list', () => {
  it('puts notes with flow first and keeps each group in its order', () => {
    const notes = [
      note('empty-a', [pool(true), pool(true)]),
      note('flow-a', [pool(true), pool(false)]),
      note('old'),
      note('empty-b', [pool(true)]),
      note('flow-b', [pool(false)]),
    ];
    expect(flowFirst(notes).map((n) => n.id)).toEqual([
      'flow-a',
      'old',
      'flow-b',
      'empty-a',
      'empty-b',
    ]);
  });

  it('says a note has no flow only when every pool holds no trade in the window', () => {
    expect(hasFlow(note('x', [pool(true), pool(true)]))).toBe(false);
    expect(hasFlow(note('x', [pool(true), pool(false)]))).toBe(true);
    expect(hasFlow(note('x'))).toBe(true);
  });
});

describe('the backfill cap', () => {
  it('defaults to 20000 items and rejects less than one', () => {
    expect(loadConfig({}).arrival.backfillMaxItems).toBe(20_000);
    expect(() => loadConfig({ WHOKNEW_BACKFILL_MAX_ITEMS: '0' })).toThrow();
  });
});
