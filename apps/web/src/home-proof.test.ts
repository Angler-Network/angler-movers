import type { FollowUp, SharedTransaction } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { mostSharedTransaction, watcherNote } from './home-proof.ts';

const shared = (tx: string, noteIds: string[], txUsd = 100): SharedTransaction => ({
  tx,
  txUrl: `https://solscan.io/tx/${tx}`,
  txUsd,
  noteIds,
});

describe('the shared transaction the home page links to', () => {
  it('is the one under the most headlines, across wallets', () => {
    const buyers = [
      { shared: [shared('two', ['a', 'b'], 9_000)] },
      { shared: [shared('three', ['c', 'd', 'e'], 50)] },
    ];
    expect(mostSharedTransaction(buyers)?.tx).toBe('three');
  });

  it('goes to the larger purchase on a tie, and joins a signature listed under two wallets', () => {
    expect(
      mostSharedTransaction([
        { shared: [shared('small', ['a', 'b'], 10)] },
        { shared: [shared('large', ['c', 'd'], 20)] },
      ])?.tx,
    ).toBe('large');
    const joined = mostSharedTransaction([
      { shared: [shared('one', ['a', 'b'])] },
      { shared: [shared('one', ['b', 'c'])] },
    ]);
    expect(joined?.noteIds).toEqual(['a', 'b', 'c']);
  });

  it('is undefined when no wallet has one', () => {
    expect(mostSharedTransaction([])).toBeUndefined();
    expect(mostSharedTransaction([{ shared: [] }])).toBeUndefined();
  });
});

const note = (id: string, createdAt: string, followUp?: FollowUp) => ({
  id,
  createdAt,
  ...(followUp && { followUp }),
});
const wrote = (noteId: string) => ({
  outcome: { kind: 'note' as const, text: 'note written', noteId },
});
const checked = { noteId: 'old' } as FollowUp;

describe('the watcher note the home page links to', () => {
  it('is the newest note a watcher run wrote, not a newer one asked for on demand', () => {
    const notes = [
      note('asked', '2026-12-14T12:00:00.000Z'),
      note('new', '2026-12-14T11:00:00.000Z'),
      note('old', '2026-12-14T10:00:00.000Z'),
    ];
    const runs = [
      wrote('old'),
      wrote('new'),
      { outcome: { kind: 'skipped' as const, text: 'skipped' } },
      { outcome: undefined },
    ];
    expect(watcherNote(runs, notes)?.id).toBe('new');
  });

  it('prefers a watcher note with its one-hour check', () => {
    const notes = [
      note('new', '2026-12-14T11:00:00.000Z'),
      note('old', '2026-12-14T10:00:00.000Z', checked),
    ];
    expect(watcherNote([wrote('new'), wrote('old')], notes)?.id).toBe('old');
  });

  it('is undefined with no run, or when the run names a note that is not shown', () => {
    expect(watcherNote([], [note('asked', '2026-12-14T12:00:00.000Z')])).toBeUndefined();
    expect(watcherNote([wrote('gone')], [])).toBeUndefined();
  });
});
