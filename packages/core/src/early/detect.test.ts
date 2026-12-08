import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import type { Evidence } from '../model.ts';
import { checkGrounding } from '../note/index.ts';
import { SEC, T } from '../prenews/testing.ts';
import type { WhoKnewNote } from '../whoknew/model.ts';
import { createDetector } from './detect.ts';
import { createEarlyActiveStore } from './store.ts';

/** What a reader must never be told: nothing here accuses a wallet. */
const ACCUSATION = /insider|front.?run|illegal|fraud|cheat|scam|leak|tipped|manipulat|guilty|knew/i;

const WALLET = 'WatchedWallet11111111111111111111111111111111';
const MINT = 'NewTokenMint1111111111111111111111111111111';
const POOL = 'NewPool11111111111111111111111111111111111';

/** A stored Who knew note in which the wallet is a largest buyer before a news item. */
function earlierNote(newsId: number, series: 'all' | 'large' = 'all'): WhoKnewNote {
  const evidence: Evidence[] = [];
  const add = (
    kind: Evidence['kind'],
    label: string,
    value: string | number,
    unit: Evidence['unit'],
  ) => {
    const id = `e${evidence.length + 1}`;
    evidence.push({
      id,
      kind,
      label,
      value,
      unit,
      source: {
        provider: 'coingecko',
        url: `https://source.test/${newsId}/${id}`,
        endpoint: '/x',
        fetchedAt: '2026-12-01T00:00:00.000Z',
      },
    });
    return id;
  };
  const headline = add('trades', 'Token', 'OLD', 'text');
  add('news', 'News headline', `Old news ${newsId}`, 'text');
  add('news', 'Time the news was published', '2026-12-01T00:00:00.000Z', 'time');
  const pool = add('trades', 'Pool', 'OldPool', 'address');
  return {
    id: `${newsId}-OldMint`,
    news: {
      id: newsId,
      title: `Old news ${newsId}`,
      url: 'https://news.test/a',
      publishedAt: '2026-12-01T00:00:00.000Z',
    },
    token: { symbol: 'OLD', mint: 'OldMint' },
    draft: { headline: `{${headline}}`, sentences: [{ text: `{${pool}}`, evidence: [pool] }] },
    summary: [
      {
        pool,
        series,
        empty: false,
        window: add(
          'trades',
          'Window before publication',
          '2026-11-30T23:45:00.000Z to 2026-12-01T00:00:00.000Z',
          'period',
        ),
        covered: add('trades', 'Data covers the whole window', 'yes', 'text'),
        buyers: [
          {
            wallet: add('trades', 'wallet', WALLET, 'address'),
            usd: add('trades', 'amount bought', 1234, 'usd'),
            tx: add('trades', 'tx', `OldTx${newsId}`, 'address'),
            txUsd: add('trades', 'amount of the largest buy', 1000, 'usd'),
          },
        ],
      },
    ],
    evidence,
    createdAt: '2026-12-01T00:10:00.000Z',
    demo: false,
  };
}

const trade = (usd: number, at = T - 60 * SEC, id = 'a') => ({
  id,
  txHash: `Tx${id}`,
  at,
  kind: 'buy' as const,
  usd,
  wallet: WALLET,
  anomalous: false,
});

const buffered = (from = T - 3_600 * SEC) => ({
  pools: {
    [POOL]: {
      mint: MINT,
      all: {
        trades: [trade(900, T - 120 * SEC, 'a'), trade(300, T - 60 * SEC, 'b')],
        from,
        to: T,
        endpoint: '/pool/trades',
      },
    },
  },
});

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'early-test-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

function setup(published: string[], notes = [earlierNote(1), earlierNote(2)]) {
  const config = loadConfig({ MOVERS_DATA_DIR: dir, EARLY_ACTIVE_MAX_PER_HOUR: '2' });
  const store = createEarlyActiveStore({ dataDir: dir, early: config.early });
  const feeds: number[] = [];
  const warnings: string[] = [];
  const detector = createDetector({
    config,
    coingecko: {
      token: async () =>
        ({
          data: { data: { attributes: { symbol: 'NEW' } } },
          endpoint: '/tokens/x',
          pageUrl: 'https://cg.test/token',
        }) as never,
      poolPageUrl: (pool) => `https://cg.test/pool/${pool}`,
    },
    news: {
      newsFeed: async () => {
        feeds.push(1);
        return { items: [], published };
      },
    },
    notes: async () => notes,
    store,
    warn: (message) => warnings.push(message),
    now: () => T,
  });
  return { detector, store, feeds, warnings };
}

describe('the early buyers pass', () => {
  it('writes one grounded note when a watched wallet buys and the feed holds no item, and does not repeat it', async () => {
    const { detector, store, feeds } = setup([]);
    const [note] = await detector.pass(buffered());
    expect(note).toBeDefined();
    if (!note) return;
    expect(checkGrounding(note.draft, note.evidence).ok).toBe(true);
    expect(await store.list()).toHaveLength(1);
    expect(note.txs.sort()).toEqual(['Txa', 'Txb']);

    expect(await detector.pass(buffered())).toEqual([]);
    expect(feeds).toHaveLength(1);
    expect(await store.list()).toHaveLength(1);
  });

  it('states the check, the buffered window, the earlier events and the limits, and accuses no one', async () => {
    const [note] = await setup([]).detector.pass(buffered(T - 600 * SEC));
    const text = note?.draft.sentences.map((s) => s.text).join('\n') ?? '';
    const byId = new Map(note?.evidence.map((item) => [item.id, item]));
    const plain = text.replace(/\{(e\d+)\}/g, (_, id: string) => String(byId.get(id)?.value));
    expect(plain).toContain('The Angler feed returned 0 items for this token in ');
    expect(plain).toContain('It does not cover the whole look-back window');
    expect(plain).toContain('Coingecko has no wallet stream');
    expect(plain).toContain('does not show who owns the wallets or why they traded');
    expect(plain).toContain('Old news 1');
    expect(plain).toContain('Old news 2');
    expect(`${note?.draft.headline}\n${plain}`).not.toMatch(ACCUSATION);
    expect(note?.earlier.map((e) => e.noteId).sort()).toEqual(['1-OldMint', '2-OldMint']);
    expect(note?.brief.length).toBeGreaterThan(0);
  });

  it('says so when an earlier figure counts large trades only, or the buffer holds large trades only', async () => {
    const notes = [earlierNote(1, 'large'), earlierNote(2)];
    const buffer = buffered();
    const pool = buffer.pools[POOL];
    const large = { pools: { [POOL]: { mint: MINT, large: pool.all } } };
    const [note] = await setup([], notes).detector.pass(large);
    const text = note?.draft.sentences.map((s) => s.text).join('\n') ?? '';
    expect(text).toContain('counts large trades only');
    expect(text).toContain('holds only the large trades of this pool');
  });

  it.each([
    ['an item of the feed in the window', [new Date(T - 3_600 * SEC).toISOString()]],
    ['an item at the very start of the window', [new Date(T - 86_400 * SEC).toISOString()]],
    ['an item at the very end of the window', [new Date(T).toISOString()]],
  ])('writes no note with %s', async (_name, published) => {
    const { detector, store } = setup(published);
    expect(await detector.pass(buffered())).toEqual([]);
    expect(await store.list()).toEqual([]);
  });

  it('writes a note when the only item of the feed is older than the window', async () => {
    const { detector } = setup([new Date(T - 86_400 * SEC - 1).toISOString()]);
    expect(await detector.pass(buffered())).toHaveLength(1);
  });

  it('writes no note for a pool the buffer does not hold, or when no wallet is watched', async () => {
    expect(await setup([]).detector.pass({ pools: {} })).toEqual([]);
    const { detector, feeds } = setup([], [earlierNote(1)]);
    expect(await detector.pass(buffered())).toEqual([]);
    expect(feeds).toHaveLength(0);
  });

  it('reads the Angler feed at most the configured number of times in an hour', async () => {
    const { detector, feeds, warnings } = setup([new Date(T).toISOString()]);
    const many = (index: number) => ({
      [`Pool${index}`]: { mint: `Mint${index}`, all: buffered().pools[POOL].all },
    });
    const pools = { pools: Object.assign({}, ...[1, 2, 3].map(many)) };
    await detector.pass(pools);
    expect(feeds).toHaveLength(2);
    expect(warnings.join()).toContain('over 2 Angler checks an hour');
  });
});
