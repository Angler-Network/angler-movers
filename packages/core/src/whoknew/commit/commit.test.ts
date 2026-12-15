import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import { MemoUnconfirmedError } from '../../sources/solana/index.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import { createCommitter, memoText, noteHash } from './commit.ts';

const evidence = (id: string, value: string | number, kind = 'trades' as const) => ({
  id,
  kind,
  label: id,
  value,
  unit: 'text' as const,
  source: {
    provider: 'coingecko' as const,
    url: 'https://example.test',
    endpoint: '/x',
    fetchedAt: '2026-12-08T10:00:00.000Z',
  },
});

/** A note with one pool and one buyer: the figures of the commit, and one price after item. */
const note = (over: { usd?: number; after?: number } = {}): WhoKnewNote =>
  ({
    id: '1-M',
    news: {
      id: 1,
      title: 't',
      url: 'https://news.test/1',
      publishedAt: '2026-12-08T10:00:00.000Z',
    },
    token: { symbol: 'X', mint: 'M' },
    draft: { headline: 'h', sentences: [] },
    summary: [
      {
        pool: 'e1',
        series: 'all',
        empty: false,
        window: 'e2',
        covered: 'e3',
        buyUsd: 'e4',
        sellUsd: 'e5',
        buyers: [{ wallet: 'e6', usd: 'e7', tx: 'e8', receiver: 'e9' }],
      },
    ],
    evidence: [
      evidence('e1', 'POOL'),
      evidence('e2', '09:45 to 10:00'),
      evidence('e3', 'yes'),
      evidence('e4', over.usd ?? 100),
      evidence('e5', 20),
      evidence('e6', 'SIGNER'),
      evidence('e7', over.usd ?? 100),
      evidence('e8', 'TX'),
      evidence('e9', 'RECEIVER'),
      evidence('e10', over.after ?? 3),
    ],
    priceAfter: { horizonEndsAt: '2026-12-08T11:00:00.000Z', complete: false },
    format: 1,
    createdAt: '2026-12-08T10:10:00.000Z',
    demo: false,
  }) as unknown as WhoKnewNote;

describe('the hash of a note', () => {
  it('is 64 hex characters, the same for the same figures, and blind to the price after', () => {
    expect(noteHash(note())).toMatch(/^[0-9a-f]{64}$/);
    expect(noteHash(note())).toBe(noteHash(note()));
    expect(noteHash(note({ after: -50 }))).toBe(noteHash(note()));
  });

  it.each([['an amount bought', { usd: 101 }]])('changes with %s', (_name, over) => {
    expect(noteHash(note(over))).not.toBe(noteHash(note()));
  });
});

describe('the committer', () => {
  const KEY = '5'.repeat(88);
  const config = (env: Record<string, string> = {}) =>
    loadConfig({
      DEMO_MODE: 'false',
      COINGECKO_API_KEY: 'k',
      LLM_API_KEY: 'k',
      LLM_MODEL: 'm',
      ...env,
    });

  it('is off with no key, and in demo mode', () => {
    expect(createCommitter(config(), vi.fn())).toBeUndefined();
    expect(
      createCommitter(loadConfig({ DEMO_MODE: 'true', NOTE_COMMIT_SECRET_KEY: KEY }), vi.fn()),
    ).toBeUndefined();
  });

  it('sends the hash in a memo and records the signature, before the price result', async () => {
    const send = vi.fn(async (_memo: string) => ({ signature: 'SIG' }));
    const commit = createCommitter(
      config({ NOTE_COMMIT_SECRET_KEY: KEY, NOTE_COMMIT_CLUSTER: 'devnet' }),
      vi.fn(),
      {
        sender: { send },
        now: () => Date.parse('2026-12-08T10:10:00Z'),
      },
    );
    expect(await commit?.(note())).toEqual({
      hash: noteHash(note()),
      at: '2026-12-08T10:10:00.000Z',
      beforeOutcome: true,
      cluster: 'devnet',
      status: 'sent',
      signature: 'SIG',
    });
    expect(send).toHaveBeenCalledWith(memoText(noteHash(note())));
  });

  it('keeps the note and says there is no record when the send fails, naming no key and no signature', async () => {
    const warn = vi.fn();
    const commit = createCommitter(config({ NOTE_COMMIT_SECRET_KEY: KEY }), warn, {
      sender: {
        send: async () => {
          throw new Error(`down ${KEY}`);
        },
      },
    });
    const record = await commit?.(note());
    expect(record).toMatchObject({ status: 'failed' });
    expect(record).not.toHaveProperty('signature');
    expect(warn.mock.calls.join(' ')).not.toContain(KEY);
  });

  it('dates the commit by the block time, and keeps the signature of a memo that was sent but not confirmed', async () => {
    const withTime = createCommitter(config({ NOTE_COMMIT_SECRET_KEY: KEY }), vi.fn(), {
      sender: { send: async () => ({ signature: 'SIG', blockTime: '2026-12-08T10:10:07.000Z' }) },
      now: () => Date.parse('2026-12-08T10:10:00Z'),
    });
    expect(await withTime?.(note())).toMatchObject({
      status: 'sent',
      at: '2026-12-08T10:10:07.000Z',
    });
    const slow = createCommitter(config({ NOTE_COMMIT_SECRET_KEY: KEY }), vi.fn(), {
      sender: {
        send: async () => {
          throw new MemoUnconfirmedError('SIG');
        },
      },
    });
    expect(await slow?.(note())).toMatchObject({ status: 'unconfirmed', signature: 'SIG' });
  });

  it('reads the key at the first send: a bad key makes the commit fail, not the creation of the committer', async () => {
    const warn = vi.fn();
    const commit = createCommitter(config({ NOTE_COMMIT_SECRET_KEY: KEY }), warn);
    expect(commit).toBeDefined();
    const record = await commit?.(note());
    expect(record).toMatchObject({ status: 'failed' });
    expect(warn.mock.calls.join(' ')).not.toContain(KEY);
  });

  it.each([
    [
      'takes the cluster from a node that names it',
      { NOTE_COMMIT_RPC_URL: 'https://api.devnet.solana.com' },
      'sent',
      'devnet',
    ],
    [
      'refuses a cluster setting that the node contradicts',
      { NOTE_COMMIT_RPC_URL: 'https://api.devnet.solana.com', NOTE_COMMIT_CLUSTER: 'testnet' },
      'failed',
      'testnet',
    ],
  ])('%s', async (_name, env, status, cluster) => {
    const send = vi.fn(async (_memo: string) => ({ signature: 'SIG' }));
    const commit = createCommitter(config({ NOTE_COMMIT_SECRET_KEY: KEY, ...env }), vi.fn(), {
      sender: { send },
    });
    expect(await commit?.(note())).toMatchObject({ status, cluster });
  });

  it('stops at the hourly limit and starts again an hour later', async () => {
    let clock = Date.parse('2026-12-08T10:00:00Z');
    const send = vi.fn(async (_memo: string) => ({ signature: 'SIG' }));
    const commit = createCommitter(
      config({ NOTE_COMMIT_SECRET_KEY: KEY, NOTE_COMMIT_MAX_PER_HOUR: '2' }),
      vi.fn(),
      {
        sender: { send },
        now: () => clock,
      },
    );
    const statuses: string[] = [];
    for (const _ of [1, 2, 3]) statuses.push((await commit?.(note()))?.status ?? '');
    clock += 3_600_001;
    statuses.push((await commit?.(note()))?.status ?? '');
    expect(statuses).toEqual(['sent', 'sent', 'skipped', 'sent']);
    expect(send).toHaveBeenCalledTimes(3);
  });
});
