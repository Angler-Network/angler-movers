import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { Evidence } from '../../data-model.ts';
import { checkGrounding } from '../../note/index.ts';
import { RpcUnavailableError, type TransferSource } from '../../sources/solana/index.ts';
import { NOTE_FORMATS } from '../../store/format.ts';
import { SEC, T } from '../../testing/prenews.ts';
import type { WhoKnewNote } from '../../whoknew/note-schema.ts';
import { createEarlyActiveStore } from '../store.ts';
import { createDetector, watchedWallets } from './detect.ts';

/** What a reader must never be told: nothing here accuses a wallet. */
const ACCUSATION = /insider|front.?run|illegal|fraud|cheat|scam|leak|tipped|manipulat|guilty|knew/i;

const WALLET = 'WatchedWallet11111111111111111111111111111111';
const MINT = 'NewTokenMint1111111111111111111111111111111';
const POOL = 'NewPool11111111111111111111111111111111111';

/** A stored Who knew note in which the wallet is a largest buyer before a news item. */
function earlierNote(
  newsId: number,
  series: 'all' | 'large' = 'all',
  over: { signer?: string; usd?: number } = {},
): WhoKnewNote {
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
      url: `https://news.test/${newsId}`,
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
            wallet: add('trades', 'wallet', over.signer ?? WALLET, 'address'),
            usd: add('trades', 'amount bought', over.usd ?? 1234, 'usd'),
            tx: add('trades', 'tx', `OldTx${newsId}`, 'address'),
            txUsd: add('trades', 'amount of the largest buy', 1000, 'usd'),
            ...(over.signer && { receiver: add('trades', 'receiver', WALLET, 'address') }),
          },
        ],
      },
    ],
    evidence,
    format: NOTE_FORMATS.whoknew,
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

interface Options {
  notes?: WhoKnewNote[];
  store?: ReturnType<typeof createEarlyActiveStore>;
  /** Symbols whose feed read fails. */
  failing?: Set<string>;
  clock?: { at: number };
  maxPerHour?: number;
  /** Who received the token in each transaction; by default no receiver is found. */
  transfers?: TransferSource;
  receiverMaxCalls?: number;
  /** The items of the feed tag the token but are not about it: a title that does not name it. */
  notAbout?: boolean;
}

function setup(
  published: string[],
  {
    notes,
    store,
    failing,
    clock,
    maxPerHour = 2,
    transfers,
    receiverMaxCalls = 10,
    notAbout = false,
  }: Options = {},
) {
  const config = loadConfig({
    MOVERS_DATA_DIR: dir,
    EARLY_ACTIVE_MAX_PER_HOUR: String(maxPerHour),
    WHOKNEW_RECEIVER_MAX_CALLS: String(receiverMaxCalls),
  });
  const shared = store ?? createEarlyActiveStore({ dataDir: dir, early: config.early });
  const feeds: string[] = [];
  const warnings: string[] = [];
  const detector = createDetector({
    config,
    coingecko: {
      token: async (mint) =>
        ({
          data: { data: { attributes: { symbol: mint } } },
          endpoint: '/tokens/x',
          pageUrl: 'https://cg.test/token',
        }) as never,
      poolPageUrl: (pool) => `https://cg.test/pool/${pool}`,
    },
    news: {
      newsFeed: async (symbol) => {
        feeds.push(symbol);
        if (failing?.has(symbol)) throw new Error('down');
        const items = published.map((publishedAt, id) => ({
          id,
          url: `https://news.example.com/${id}`,
          title: notAbout ? 'Virgo horoscope for the day' : `${symbol} lists on an exchange`,
          coins: [symbol],
          importanceScore: 50,
          publishedAt,
        }));
        return { items, unlinked: [], published };
      },
    },
    transfers: transfers ?? { transfer: async () => ({ fetchedAt: '', mint: MINT, received: [] }) },
    notes: async () => notes ?? [earlierNote(1), earlierNote(2)],
    store: shared,
    warn: (message) => warnings.push(message),
    now: () => clock?.at ?? T,
  });
  return { detector, store: shared, feeds, warnings };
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

  it('after a restart reads the stored notes: a reported purchase gets no note and no feed read', async () => {
    const first = setup([]);
    expect(await first.detector.pass(buffered())).toHaveLength(1);
    const restarted = setup([], { store: first.store });
    expect(await restarted.detector.pass(buffered())).toEqual([]);
    expect(restarted.feeds).toEqual([]);
  });

  it('states the check, the buffered window, the earlier events and the limits, and accuses no one', async () => {
    const [note] = await setup([]).detector.pass(buffered(T - 600 * SEC));
    const text = note?.draft.sentences.map((s) => s.text).join('\n') ?? '';
    const byId = new Map(note?.evidence.map((item) => [item.id, item]));
    const plain = text.replace(/\{(e\d+)\}/g, (_, id: string) => String(byId.get(id)?.value));
    expect(plain).toContain(
      'The Angler feed returned 0 items that have this token as their subject in ',
    );
    expect(plain).toContain('It does not cover the whole look-back window');
    expect(plain).toContain('2 buys of at least 100 each');
    expect(plain).toContain('covers only the pools that the agent buffers');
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
    const [note] = await setup([], { notes }).detector.pass(large);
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

  it('writes a note when the only item in the window only mentions the token', async () => {
    const { detector } = setup([new Date(T - 3_600 * SEC).toISOString()], { notAbout: true });
    expect(await detector.pass(buffered())).toHaveLength(1);
  });

  it('writes a note when the only item of the feed is older than the window', async () => {
    const { detector } = setup([new Date(T - 86_400 * SEC - 1).toISOString()]);
    expect(await detector.pass(buffered())).toHaveLength(1);
  });

  it('leaves out a buy whose transaction credits another wallet, and keeps one that credits the signer', async () => {
    const credits = (owner: string): TransferSource => ({
      transfer: async () => ({
        fetchedAt: '',
        mint: MINT,
        received: [{ owner, amount: '1' }],
      }),
    });
    const other = setup([], { transfers: credits('SomeoneElse') });
    expect(await other.detector.pass(buffered())).toEqual([]);
    expect(await other.store.list()).toEqual([]);
    const own = setup([], { transfers: credits(WALLET) });
    expect(await own.detector.pass(buffered())).toHaveLength(1);
  });

  it('reads no more transactions in a pass than the budget, and keeps the buys it did not read', async () => {
    let reads = 0;
    const other: TransferSource = {
      transfer: async () => {
        reads++;
        return { fetchedAt: '', mint: MINT, received: [{ owner: 'SomeoneElse', amount: '1' }] };
      },
    };
    const capped = setup([], { transfers: other, receiverMaxCalls: 1 });
    const [note] = await capped.detector.pass(buffered());
    expect(reads).toBe(1);
    expect(note?.txs).toEqual(['Txb']);
  });

  it('stops reading transactions for the rest of the pass when the node limits the calls', async () => {
    let reads = 0;
    const limited: TransferSource = {
      transfer: async () => {
        reads++;
        throw new RpcUnavailableError('limited');
      },
    };
    const [kept] = await setup([], { transfers: limited }).detector.pass(buffered());
    expect(reads).toBe(1);
    expect(kept?.txs.sort()).toEqual(['Txa', 'Txb']);
  });

  it('words an earlier event of a wallet that received the token in a transaction another wallet signed with that transaction only, and applies the minimum', async () => {
    const relayed = [
      earlierNote(1, 'all', { signer: 'RelayWallet' }),
      earlierNote(2, 'all', { signer: 'RelayWallet' }),
    ];
    const [note] = await setup([], { notes: relayed }).detector.pass(buffered());
    const byId = new Map(note?.evidence.map((item) => [item.id, item]));
    const plain = (note?.draft.sentences.map((s) => s.text).join('\n') ?? '').replace(
      /\{(e\d+)\}/g,
      (_, id: string) => String(byId.get(id)?.value),
    );
    expect(plain).toContain(
      'received the token in a transaction worth 1000, signed by another wallet',
    );
    expect(plain).not.toContain('1234');
    expect(await watchedWallets([earlierNote(1), earlierNote(2)], 2000)).toEqual(new Map());
    expect([...(await watchedWallets(relayed, 1000)).keys()]).toEqual([WALLET]);
    expect(await watchedWallets(relayed, 1001)).toEqual(new Map());
  });

  it('writes no note for a pool the buffer does not hold, or when no wallet is watched', async () => {
    expect(await setup([]).detector.pass({ pools: {} })).toEqual([]);
    const { detector, feeds } = setup([], { notes: [earlierNote(1)] });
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

  it('gives a failed feed read its slot back and tries the token on the next pass', async () => {
    const many = (mints: string[]) => ({
      pools: Object.assign(
        {},
        ...mints.map((mint) => ({
          [`Pool${mint}`]: {
            mint,
            all: {
              trades: [trade(500, T - 60 * SEC, mint)],
              from: T - 3_600 * SEC,
              to: T,
              endpoint: '/pool/trades',
            },
          },
        })),
      ),
    });
    const failing = new Set(['Bad']);
    const { detector, feeds, warnings } = setup([], { failing, maxPerHour: 3 });
    const notes = await detector.pass(many(['Bad', 'Good1', 'Good2']));
    expect(feeds).toEqual(['Bad', 'Good1', 'Good2']);
    expect(notes.map((note) => note.token.mint)).toEqual(['Good1', 'Good2']);
    expect(warnings.join()).toContain('Bad: read failed');

    failing.clear();
    expect(await detector.pass(many(['Bad']))).toHaveLength(1);
    expect(feeds.at(-1)).toBe('Bad');
  });

  it('writes one note per token in the cooldown, and lists the later purchases in the next', async () => {
    const clock = { at: T };
    const { detector, feeds } = setup([], { clock });
    expect(await detector.pass(buffered())).toHaveLength(1);

    const later = (at: number) => ({
      pools: {
        [POOL]: {
          mint: MINT,
          all: {
            trades: [trade(500, at - 60 * SEC, 'c')],
            from: T - 3_600 * SEC,
            to: at,
            endpoint: '/pool/trades',
          },
        },
      },
    });
    clock.at = T + 600 * SEC;
    expect(await detector.pass(later(clock.at))).toEqual([]);
    expect(feeds).toHaveLength(1);

    clock.at = T + 1_800 * SEC;
    const [next] = await detector.pass(later(clock.at));
    expect(next?.txs).toEqual(['Txc']);
  });
});
