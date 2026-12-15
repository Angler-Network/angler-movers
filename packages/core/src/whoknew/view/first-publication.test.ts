import { describe, expect, it } from 'vitest';
import { checkGrounding } from '../../note/index.ts';
import type { RelatedItem, RelatedSource } from '../../sources/angler/related.ts';
import { relatedPageSchema } from '../../sources/angler/related.ts';
import type { TransferSource } from '../../sources/solana/index.ts';
import { SEC, T, trade } from '../../testing/prenews.ts';
import { candle, event, fakeCoingecko, liveConfig } from '../../testing/whoknew.ts';
import { type BuildDeps, finish, prepare } from '../analysis/build.ts';
import { whoKnewNoteSchema } from '../note-schema.ts';
import {
  earliestEarlier,
  PUBLICATION_OUTCOME_TEXT,
  publicationOutcome,
} from './first-publication.ts';

const iso = (ms: number) => new Date(ms).toISOString();
const related = (id: number, secondsBefore: number, url?: string): RelatedItem => ({
  id,
  title: `Item ${id}`,
  url: url ?? `https://news.example.com/${id}`,
  published_at: iso(T - secondsBefore * SEC),
  source_id: 7,
});

describe('first publication check: the outcome of one transaction', () => {
  const selectedMs = T;
  const at = (secondsBefore: number) => T - secondsBefore * SEC;

  it('is "After earlier coverage" only when the earliest coverage < the transaction < the selected news', () => {
    expect(publicationOutcome({ read: true, firstMs: at(250), txMs: at(200), selectedMs })).toBe(
      'after-earlier-coverage',
    );
  });

  it('is "No earlier coverage found" when no earlier item exists, or the transaction came before the earliest one', () => {
    expect(publicationOutcome({ read: true, firstMs: undefined, txMs: at(200), selectedMs })).toBe(
      'no-earlier-coverage',
    );
    expect(publicationOutcome({ read: true, firstMs: at(100), txMs: at(200), selectedMs })).toBe(
      'no-earlier-coverage',
    );
  });

  it('is "Inconclusive" for equal times, an unread list, or a transaction with no time', () => {
    // Block times are whole seconds: the same second cannot be ordered.
    expect(
      publicationOutcome({ read: true, firstMs: at(200) + 400, txMs: at(200), selectedMs }),
    ).toBe('inconclusive');
    expect(publicationOutcome({ read: true, firstMs: at(250), txMs: T + 300, selectedMs })).toBe(
      'inconclusive',
    );
    expect(publicationOutcome({ read: false, firstMs: at(250), txMs: at(200), selectedMs })).toBe(
      'inconclusive',
    );
    expect(publicationOutcome({ read: true, firstMs: at(250), txMs: undefined, selectedMs })).toBe(
      'inconclusive',
    );
  });

  it('shows the exact wording of each outcome, and none of it says what anyone knew', () => {
    expect(PUBLICATION_OUTCOME_TEXT).toEqual({
      'after-earlier-coverage': 'After earlier coverage',
      inconclusive: 'Inconclusive',
      'no-earlier-coverage': 'No earlier coverage found',
    });
    for (const text of Object.values(PUBLICATION_OUTCOME_TEXT)) {
      expect(text).not.toMatch(/insider|knew|learn|tipped|leak/i);
    }
  });

  it('takes as earliest coverage the first item published before the news, not the news itself, a later item or one with no link', () => {
    const items = [
      related(event.newsId, 400),
      related(2, -60),
      related(3, 500, 'tg://not-a-page'),
      related(4, 120),
      related(5, 250),
    ];
    expect(earliestEarlier(items, event.newsId, event.publishedAt)?.id).toBe(5);
    expect(earliestEarlier([related(2, -60)], event.newsId, event.publishedAt)).toBeUndefined();
  });

  it('reads the related route with items: null as no item', () => {
    expect(relatedPageSchema.parse({ items: null }).items).toEqual([]);
  });
});

const trades = [
  trade(300, { wallet: 'BigBuyerWallet', usd: 9000, txHash: 'BigBuyerTx' }),
  trade(200, { wallet: 'SmallBuyerWallet', usd: 400, txHash: 'SmallBuyerTx' }),
  trade(100, { kind: 'sell', wallet: 'SellerWallet', usd: 700 }),
];
const candles = [candle(1, 1, 1.1), candle(2, 1.1, 1.2), candle(3, 1.2, 1.5)];
const noTransfers: TransferSource = {
  transfer: async () => {
    throw new Error('not read in this test');
  },
};

async function note(source: RelatedSource | undefined, warn: (m: string) => void = () => {}) {
  const deps: BuildDeps = {
    config: liveConfig,
    source: fakeCoingecko(liveConfig, { trades, candles }),
    transfers: noTransfers,
    ...(source && { related: source }),
    warn,
    now: () => T + 10 * 60 * SEC,
  };
  const built = await finish(event, await prepare(event, deps), deps);
  if (!built) throw new Error('no note');
  return built;
}

describe('first publication check in a Who knew note', () => {
  // An earlier item 250 s before the news: between the big buy (300 s) and the small one (200 s).
  const cluster = [related(event.newsId, 0), related(9, 250), related(11, -60)];

  it('places each listed buy between the earliest coverage and the news, every time a stored item with a source', async () => {
    const n = await note({ related: async () => cluster });
    expect(whoKnewNoteSchema.parse(n)).toEqual(n);
    expect(checkGrounding(n.draft, n.evidence)).toEqual({ ok: true });
    const check = n.firstPublication;
    const byId = new Map(n.evidence.map((item) => [item.id, item]));
    const value = (id: string | undefined) => (id ? byId.get(id)?.value : undefined);

    expect(value(check?.published)).toBe(event.publishedAt);
    // The news itself is not one of the items grouped with it.
    expect(value(check?.related)).toBe(2);
    expect(value(check?.earliest)).toBe(iso(T - 250 * SEC));
    expect(value(check?.earliestTitle)).toBe('Item 9');
    expect(byId.get(check?.earliest ?? '')?.source.url).toBe('https://news.example.com/9');
    expect(byId.get(check?.earliest ?? '')?.source.endpoint).toBe('/v1/news/{id}/related');

    const rows = check?.checks.map((row) => ({
      wallet: value(row.wallet),
      at: value(row.at),
      outcome: row.outcome,
      source: byId.get(row.at ?? '')?.source.url,
    }));
    expect(rows).toEqual([
      {
        wallet: 'BigBuyerWallet',
        at: iso(T - 300 * SEC),
        outcome: 'no-earlier-coverage',
        source: expect.stringContaining('BigBuyerTx'),
      },
      {
        wallet: 'SmallBuyerWallet',
        at: iso(T - 200 * SEC),
        outcome: 'after-earlier-coverage',
        source: expect.stringContaining('SmallBuyerTx'),
      },
    ]);
    // Every id the check holds is a stored item with a link a reader can open.
    const ids = [
      check?.published,
      check?.related,
      check?.earliest,
      check?.earliestTitle,
      ...(check?.checks.flatMap((row) => [row.pool, row.wallet, row.tx, row.at]) ?? []),
    ];
    for (const id of ids) expect(byId.get(id ?? '')?.source.url).toMatch(/^https:\/\//);
  });

  it('finds no earlier coverage when Angler groups no earlier item with the news', async () => {
    const n = await note({ related: async () => [related(11, -60)] });
    expect(n.firstPublication?.earliest).toBeUndefined();
    expect(n.firstPublication?.checks.map((row) => row.outcome)).toEqual([
      'no-earlier-coverage',
      'no-earlier-coverage',
    ]);
  });

  it('is inconclusive for every buy when the related read fails, and says why in the log', async () => {
    const warnings: string[] = [];
    const n = await note(
      {
        related: async () => {
          throw new Error('route down');
        },
      },
      (m) => warnings.push(m),
    );
    expect(n.firstPublication?.related).toBeUndefined();
    expect(n.firstPublication?.checks.map((row) => row.outcome)).toEqual([
      'inconclusive',
      'inconclusive',
    ]);
    expect(warnings.join('\n')).toMatch(/related stories of news 4242 not read/);
  });

  it('adds no check when the related stories cannot be read here (no key, no recording)', async () => {
    expect((await note({ related: async () => undefined })).firstPublication).toBeUndefined();
    expect((await note(undefined)).firstPublication).toBeUndefined();
  });
});
