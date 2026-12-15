import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { fetchRelated, type RelatedItem } from '../../sources/angler/related.ts';
import type { TransferSource } from '../../sources/solana/index.ts';
import { SEC, T, trade } from '../../testing/prenews.ts';
import { candle, event, fakeCoingecko, liveConfig } from '../../testing/whoknew.ts';
import { finish, prepare } from '../analysis/build.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import { createWhoKnewStore } from '../note-store.ts';
import { withFirstPublication } from '../view/first-publication.ts';
import { type BackfillPassDeps, firstPublicationPass } from './first-publication-backfill.ts';

const dataDir = await mkdtemp(join(tmpdir(), 'movers-first-publication-'));
afterAll(() => rm(dataDir, { recursive: true, force: true }));
afterEach(() => vi.unstubAllGlobals());

const noTransfers: TransferSource = {
  transfer: async () => {
    throw new Error('not read in this test');
  },
};

/** A note as an earlier build stored it: complete, with no first publication check. */
async function storedNote(newsId: number): Promise<WhoKnewNote> {
  const deps = {
    config: liveConfig,
    source: fakeCoingecko(liveConfig, {
      trades: [
        trade(300, { wallet: 'BigBuyerWallet', usd: 9000, txHash: `Big${newsId}` }),
        trade(200, { wallet: 'SmallBuyerWallet', usd: 400, txHash: `Small${newsId}` }),
      ],
      candles: [candle(1, 1, 1.1), candle(2, 1.1, 1.2)],
    }),
    transfers: noTransfers,
    warn: () => undefined,
    now: () => T + 2 * 3_600 * SEC,
  };
  const about = { ...event, newsId };
  const note = await finish(about, await prepare(about, deps), deps);
  if (!note) throw new Error('no note');
  expect(note.firstPublication).toBeUndefined();
  return note;
}

const earlier: RelatedItem = {
  id: 99,
  title: 'The same story, earlier',
  url: 'https://news.example.com/earlier',
  published_at: new Date(T - 250 * SEC).toISOString(),
};
const at = new Date(T + 3 * 3_600 * SEC).toISOString();
const ctx = { at, config: liveConfig, warn: () => undefined };

async function setup(notes: WhoKnewNote[]) {
  const store = createWhoKnewStore(
    { ...liveConfig, dataDir: await mkdtemp(join(dataDir, 'store-')) },
    () => undefined,
  );
  for (const note of notes) await store.save(note);
  const warnings: string[] = [];
  const reads: number[] = [];
  const deps = (check: BackfillPassDeps['check']): BackfillPassDeps => ({
    store,
    check: async (note) => {
      reads.push(note.news.id);
      return check(note);
    },
    attempts: new Map(),
    maxPerPass: 10,
    maxAttempts: 2,
    log: { warn: (m) => warnings.push(m) },
  });
  return { store, warnings, reads, deps };
}

const raw = async (store: ReturnType<typeof createWhoKnewStore>, id: string) =>
  JSON.stringify(await store.get(id));

describe('first publication backfill of stored notes', () => {
  it('adds the check once to a note without it, and changes nothing else of the note', async () => {
    const note = await storedNote(501);
    const { store, reads, deps } = await setup([note]);
    const pass = deps(async (n) => withFirstPublication(n, { items: [earlier] }, ctx));

    expect(await firstPublicationPass(pass)).toMatchObject({ added: 1, failed: 0, left: 0 });
    const saved = await store.get(note.id);
    expect(saved?.firstPublication?.checks.map((row) => row.outcome)).toEqual([
      'no-earlier-coverage',
      'after-earlier-coverage',
    ]);
    // The stored items keep their ids and values; the check only adds items after them.
    const { firstPublication: _check, evidence, ...rest } = saved ?? note;
    const { evidence: before, ...stored } = note;
    expect(rest).toEqual(stored);
    expect(evidence.slice(0, before.length)).toEqual(before);
    expect(evidence.length).toBeGreaterThan(before.length);

    expect(await firstPublicationPass(pass)).toMatchObject({ added: 0, left: 0 });
    expect(reads).toEqual([501]);
  });

  it('leaves a note that has the check untouched and reads nothing for it', async () => {
    const note = withFirstPublication(await storedNote(502), { items: [] }, ctx);
    const { store, reads, deps } = await setup([note]);
    const before = await raw(store, note.id);
    expect(await firstPublicationPass(deps(async (n) => n))).toMatchObject({ added: 0, left: 0 });
    expect(reads).toEqual([]);
    expect(await raw(store, note.id)).toBe(before);
  });

  it('stores nothing when the read fails, tries again on a later pass, and stops after its attempts', async () => {
    const note = await storedNote(503);
    const { store, reads, warnings, deps } = await setup([note]);
    const before = await raw(store, note.id);
    const pass = deps(async () => {
      throw new Error('route down');
    });
    expect(await firstPublicationPass(pass)).toMatchObject({ added: 0, failed: 1, left: 1 });
    expect(await raw(store, note.id)).toBe(before);
    expect(await firstPublicationPass(pass)).toMatchObject({ failed: 1, left: 0 });
    expect(await firstPublicationPass(pass)).toMatchObject({ failed: 0, left: 0 });
    expect(reads).toEqual([503, 503]);
    expect(warnings[0]).toMatch(/first publication check of 503-\S+ not added \(try 1 of 2\)/);
    expect(await raw(store, note.id)).toBe(before);
  });

  it('logs a related route of another shape and goes on with the next note of the pass', async () => {
    const odd = await storedNote(504);
    const fine = await storedNote(505);
    const { store, warnings, deps } = await setup([odd, fine]);
    const before = await raw(store, odd.id);
    vi.stubGlobal('fetch', async (url: string) =>
      url.includes('/504/')
        ? Response.json({ data: [earlier] })
        : Response.json({ items: [earlier] }),
    );
    const options = { baseUrl: 'https://api.example.com', apiKey: 'k', timeoutMs: 1_000 };
    const pass = deps(async (n) =>
      withFirstPublication(n, { items: await fetchRelated(options, n.news.id) }, ctx),
    );
    expect(await firstPublicationPass(pass)).toMatchObject({ added: 1, failed: 1 });
    expect(warnings.join('\n')).toMatch(/first publication check of 504-\S+ not added/);
    expect(await raw(store, odd.id)).toBe(before);
    expect((await store.get(fine.id))?.firstPublication).toBeDefined();
  });

  it('reads the newest notes first, at most the cap a pass', async () => {
    const notes = [await storedNote(506), await storedNote(507), await storedNote(508)];
    const dated = notes.map((note, index) => ({
      ...note,
      news: { ...note.news, publishedAt: new Date(T + index * 3_600 * SEC).toISOString() },
    }));
    const { reads, deps } = await setup(dated);
    const pass = {
      ...deps(async (n) => withFirstPublication(n, { items: [] }, ctx)),
      maxPerPass: 2,
    };
    expect(await firstPublicationPass(pass)).toMatchObject({ added: 2, left: 1 });
    expect(reads).toEqual([508, 507]);
    expect(await firstPublicationPass(pass)).toMatchObject({ added: 1, left: 0 });
    expect(reads).toEqual([508, 507, 506]);
  });
});
