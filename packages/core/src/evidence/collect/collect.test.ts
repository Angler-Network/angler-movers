import { describe, expect, it } from 'vitest';
import { type Evidence, evidenceSchema, type Move } from '../../data-model.ts';
import { NewsNotReadError } from '../../sources/angler/index.ts';
import { AT, demo, fixtureMoves, limits, sources } from '../../testing/evidence.ts';
import {
  FixtureError,
  FixtureMissingError,
  fixturesRoot,
  listFixtureIds,
} from '../../util/files/fixtures.ts';
import { HttpError, UnreachableError } from '../../util/net/http.ts';
import { HOLDER_KIND } from '../items/holder-types.ts';
import { topPool } from '../items/pool-items.ts';
import { TRADES_RANGE_LABEL } from '../items/trade-items.ts';
import { WINDOWS } from '../items/window.ts';
import { LABELS } from '../silent/labels.ts';
import { silentSettings } from '../silent/settings.ts';
import { collectEvidence, type EvidenceSources } from './collect.ts';
import { MARKET_CHANGE_LABEL } from './fetch-coingecko.ts';

// A recording made without a paid plan has no top-holders response; one made with a key has it.
const holderMints = new Set(await listFixtureIds(`${fixturesRoot(demo)}/coingecko`, 'top_holders'));

const options = { now: () => new Date(AT), subjectFields: demo.arrival.subjectFields };
const secretUrl = 'https://rpc.example.com/?api-key=SECRET';
const collect = (move: Move, from: EvidenceSources = sources, warn?: (message: string) => void) =>
  collectEvidence(move, from, limits, warn ? { ...options, warn } : options);

const fromProvider = (items: Evidence[], provider: Evidence['source']['provider']) =>
  items.filter((item) => item.source.provider === provider);
const withoutIds = (items: Evidence[]) => items.map(({ id: _id, ...rest }) => rest);
const sequential = (items: Evidence[]) => items.map((_, index) => `e${index + 1}`);

/** The first fixture token that has news, so a failed source always has items to drop. */
async function moveWithNews(): Promise<[Move, Evidence[]]> {
  for (const move of await fixtureMoves()) {
    const items = await collect(move);
    if (items.some((item) => item.kind === 'news')) return [move, items];
  }
  throw new Error('no fixture token has news');
}

describe('collectEvidence on fixtures', () => {
  it('gives every token sourced items with unique ids e1..eN', async () => {
    for (const move of await fixtureMoves()) {
      const items = await collect(move);
      expect(items.map((item) => item.id)).toEqual(sequential(items));
      for (const item of items) {
        expect(evidenceSchema.safeParse(item).success).toBe(true);
        expect(item.source.url).toMatch(/^https:\/\//);
        expect(item.source.endpoint).not.toBe('');
      }
      const kinds = new Set(items.map((item) => item.kind));
      for (const kind of [
        'price',
        'price_change',
        'volume',
        'liquidity',
        'market_cap',
        'ohlcv',
        'trades',
        'supply',
        'authority',
      ] as const) {
        expect(kinds.has(kind), `${move.token.symbol} has no ${kind}`).toBe(true);
      }
      expect(kinds.has('holders'), `${move.token.symbol} holders item`).toBe(
        holderMints.has(move.token.mint),
      );
    }
  });

  it('links every pool figure to the page of the pool it comes from', async () => {
    for (const move of await fixtureMoves()) {
      const { data } = await sources.coingecko.tokenPools(move.token.mint);
      const address = topPool(data.data, move.token.mint, move.window, limits)?.attributes.address;
      if (!address) throw new Error(`no top pool for ${move.token.symbol}`);
      const items = await collect(move);
      const poolKinds = new Set(['price_change', 'liquidity', 'ohlcv', 'trades']);
      // SOL's change is a figure of the markets list, not of the pool.
      const poolItems = items.filter(
        (item) => poolKinds.has(item.kind) && item.label !== MARKET_CHANGE_LABEL,
      );
      expect(poolItems.length).toBeGreaterThan(0);
      for (const item of poolItems)
        expect(item.source.url).toMatch(new RegExp(`/pools/${address}$`));
    }
  });

  it.each(Object.keys(WINDOWS) as (keyof typeof WINDOWS)[])(
    'reports the recorded figures and units for the %s window',
    async (window) => {
      for (const move of await fixtureMoves(window)) {
        const { mint } = move.token;
        const token = (await sources.coingecko.token(mint)).data.data.attributes;
        const { data } = await sources.coingecko.tokenPools(mint);
        const pool = data.data
          .filter((p) => p.relationships.base_token.data.id.endsWith(`_${mint}`))
          .sort(
            (a, b) => (b.attributes.reserve_in_usd ?? 0) - (a.attributes.reserve_in_usd ?? 0),
          )[0];
        if (!pool) throw new Error('no base pool');
        const items = await collect(move);
        const find = (kind: Evidence['kind']) => items.find((item) => item.kind === kind);

        expect(find('price')).toMatchObject({ value: token.price_usd, unit: 'usd' });
        // The token endpoint counts Solana DEX pools only; the label says so, since a coin page also counts exchanges.
        expect(find('volume')).toMatchObject({
          value: token.volume_usd.h24,
          unit: 'usd',
          label: expect.stringMatching(/Solana DEX volume .*onchain pools only/),
        });
        expect(find('market_cap')).toMatchObject({
          value: token.market_cap_usd ?? token.fdv_usd,
          unit: 'usd',
        });
        expect(find('price_change')).toMatchObject({
          value: pool.attributes.price_change_percentage[WINDOWS[window].poolKey],
          unit: 'pct',
        });
        expect(find('liquidity')).toMatchObject({
          value: pool.attributes.reserve_in_usd,
          unit: 'usd',
        });
      }
    },
  );

  it('adds news with the article as the source', async () => {
    const [, items] = await moveWithNews();
    for (const item of items.filter((i) => i.kind === 'news')) {
      expect(item.source.provider).toBe('angler');
      expect(typeof item.value).toBe('string');
      expect(item.unit).toBe('text');
    }
  });

  it('stores a revoked authority as the word revoked', async () => {
    const items = (await Promise.all((await fixtureMoves()).map((move) => collect(move)))).flat();
    expect(items.some((i) => i.kind === 'authority' && i.value === 'revoked')).toBe(true);
  });
});

describe('a failing source', () => {
  const fail = () => Promise.reject(new Error(secretUrl));

  it.each(['coingecko', 'solana', 'angler'] as const)(
    'drops only the items of %s and logs its name',
    async (failed) => {
      const broken: EvidenceSources = {
        coingecko: {
          ...sources.coingecko,
          ...(failed === 'coingecko' && {
            token: fail,
            tokenPools: fail,
            topHolders: fail,
            categoryMarkets: fail,
          }),
        },
        chain: failed === 'solana' ? { tokenFacts: fail, holderAccounts: fail } : sources.chain,
        news:
          failed === 'angler'
            ? { newsForCoin: fail, newsFeed: fail, newsByName: fail }
            : sources.news,
      };
      const [move, full] = await moveWithNews();
      const warnings: string[] = [];
      const partial = await collect(move, broken, (message) => warnings.push(message));

      expect(fromProvider(full, failed).length).toBeGreaterThan(0);
      expect(fromProvider(partial, failed)).toEqual([]);
      // The holder types join the CoinGecko list and the Solana read: either failing changes them.
      const single = (items: Evidence[]) => items.filter((item) => item.kind !== HOLDER_KIND);
      for (const provider of ['coingecko', 'solana', 'angler'] as const) {
        if (provider === failed) continue;
        expect(withoutIds(single(fromProvider(partial, provider)))).toEqual(
          withoutIds(single(fromProvider(full, provider))),
        );
      }
      expect(partial.map((item) => item.id)).toEqual(sequential(partial));
      expect(warnings.length).toBeGreaterThan(0);
      for (const message of warnings) {
        expect(message).toContain(failed);
        expect(message).not.toContain('SECRET');
      }
    },
  );

  it('drops only the trade counts when one CoinGecko call fails, and logs the call and status', async () => {
    const [move, full] = await moveWithNews();
    const warnings: string[] = [];
    const broken: EvidenceSources = {
      ...sources,
      coingecko: {
        ...sources.coingecko,
        tradesRange: () => Promise.reject(new HttpError(429, '/onchain/trades/range', 'coingecko')),
      },
    };
    const partial = await collect(move, broken, (message) => warnings.push(message));

    expect(withoutIds(partial)).toEqual(
      withoutIds(
        full.filter((item) => item.kind !== 'trades' && item.label !== TRADES_RANGE_LABEL),
      ),
    );
    expect(warnings).toEqual([
      'Evidence source failed: coingecko trades. CoinGecko limited the calls (HTTP 429). Run again later.',
    ]);
  });
});

const [holdersMint] = holderMints;

describe('a note whose Angler feed could not be read', () => {
  const failing = (error: unknown): EvidenceSources => ({
    ...sources,
    news: {
      newsForCoin: () => Promise.reject(error),
      newsFeed: () => Promise.reject(error),
      newsByName: () => Promise.reject(error),
    },
  });

  it.each([
    [
      new HttpError(500, '/v1/news', 'angler'),
      'Angler is not answering (HTTP 500). Run again later.',
    ],
    [
      new HttpError(429, '/v1/news', 'angler'),
      'Angler limited the calls (HTTP 429). Run again later.',
    ],
    [new UnreachableError('angler', true), 'Angler did not answer in time.'],
    [new HttpError(401, '/v1/news', 'angler'), 'Angler rejected the key (HTTP 401).'],
    [new NewsNotReadError('ANGLER_API_KEY is empty'), 'No Angler key is set on this instance.'],
  ])('names why: %s', async (error, reason) => {
    const [move] = await fixtureMoves();
    if (!move) throw new Error('no fixture token');
    const items = await collectEvidence(move, failing(error), limits, {
      ...options,
      warn: () => {},
      silent: silentSettings(demo),
    });
    expect(items.find((item) => item.label === LABELS.feedUnreadReason)?.value).toBe(reason);
  });

  it('adds no story that names the token: a note that says the news is not checked lists none', async () => {
    const [move] = await fixtureMoves();
    if (!move) throw new Error('no fixture token');
    let nameCalls = 0;
    const named: EvidenceSources = {
      ...sources,
      news: {
        newsForCoin: () => Promise.reject(new UnreachableError('angler', true)),
        newsFeed: () => Promise.reject(new UnreachableError('angler', true)),
        newsByName: async () => {
          nameCalls++;
          return [];
        },
      },
    };
    const items = await collectEvidence(move, named, limits, {
      ...options,
      warn: () => {},
      nameNews: demo.angler,
    });
    expect(items.filter((item) => item.kind === 'news')).toEqual([]);
    expect(nameCalls).toBe(0);
  });
});

describe('the top-holders share', () => {
  const holderItems = (items: Evidence[]) => items.filter((item) => item.kind === 'holders');

  it.skipIf(!holdersMint)(
    'is added for a token with a recorded response, linked to the token page, with no warning',
    async () => {
      const mint = holdersMint ?? '';
      const [base] = await fixtureMoves();
      if (!base) throw new Error('no fixtures');
      const warnings: string[] = [];
      const items = await collect({ ...base, token: { ...base.token, mint } }, sources, (m) =>
        warnings.push(m),
      );
      const [count, item, ...rest] = holderItems(items);
      expect(rest).toEqual([]);
      expect(count).toMatchObject({ unit: 'count' });
      expect(item).toMatchObject({ unit: 'pct', source: { provider: 'coingecko' } });
      expect(item?.source.url).toMatch(new RegExp(`/tokens/${mint}$`));
      expect(item?.source.endpoint).toContain('/top_holders');
      expect(warnings.filter((message) => message.includes('top_holders'))).toEqual([]);
    },
  );

  it('is absent without a recorded response or a 404, and neither logs a warning', async () => {
    const [move] = await fixtureMoves();
    if (!move) throw new Error('no fixtures');
    for (const topHolders of [
      () => Promise.reject(new FixtureMissingError('top_holders/none.json')),
      () => Promise.reject(new HttpError(404, '/top_holders', 'coingecko')),
    ]) {
      const warnings: string[] = [];
      const from = { ...sources, coingecko: { ...sources.coingecko, topHolders } };
      const items = await collect(move, from, (m) => warnings.push(m));
      expect(holderItems(items)).toEqual([]);
      expect(warnings).toEqual([]);
    }
  });

  it.each([
    [
      new HttpError(403, '/top_holders', 'coingecko'),
      '. CoinGecko rejected the key (HTTP 403). Check COINGECKO_API_KEY and COINGECKO_API_TIER.',
    ],
    [
      new FixtureError('Fixture top_holders/x.json no longer matches its schema'),
      ' (FixtureError)',
    ],
  ])('logs the call and the error kind on %s, and keeps the other items', async (error, kind) => {
    const [move] = await fixtureMoves();
    if (!move) throw new Error('no fixtures');
    const full = await collect(move);
    const warnings: string[] = [];
    const from = {
      ...sources,
      coingecko: { ...sources.coingecko, topHolders: () => Promise.reject(error) },
    };
    const partial = await collect(move, from, (m) => warnings.push(m));
    expect(withoutIds(partial)).toEqual(
      withoutIds(full.filter((item) => item.kind !== 'holders' && item.kind !== HOLDER_KIND)),
    );
    expect(warnings).toEqual([`Evidence source failed: coingecko top_holders${kind}`]);
  });
});
