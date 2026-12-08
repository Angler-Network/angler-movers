import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { FixtureMissingError } from '../fixtures.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { createGrader } from './grader.ts';
import { type GradableNote, gradeDue } from './run.ts';
import { createGradeStore, createMemoryGradeStore } from './store.ts';
import { around, config, expectation, NOTED_SEC, POOL, settings } from './testing.ts';

const note: GradableNote = {
  id: 'note1',
  move: { token: { symbol: 'AAA', name: 'Aaa', mint: POOL } },
  expectation: expectation(),
};
const READY = new Date((NOTED_SEC + settings.delaySec + settings.settleSec) * 1000);

function source(list: () => ReturnType<typeof around> | Error) {
  const calls: Parameters<CoingeckoSource['ohlcv']>[] = [];
  const coingecko: Pick<CoingeckoSource, 'ohlcv'> = {
    async ohlcv(...args) {
      calls.push(args);
      const result = list();
      if (result instanceof Error) throw result;
      return {
        data: { data: { attributes: { ohlcv_list: result } } },
        endpoint: '/onchain/networks/solana/pools/p/ohlcv/minute',
        pageUrl: `https://www.geckoterminal.com/solana/pools/${POOL}`,
        fixture: 'ohlcv/p.minute.5.json',
      } as Awaited<ReturnType<CoingeckoSource['ohlcv']>>;
    },
  };
  return { coingecko, calls };
}

const deps = (coingecko: Pick<CoingeckoSource, 'ohlcv'>, now = READY) => ({
  config,
  coingecko,
  store: createMemoryGradeStore(),
  now,
  readAt: () => now,
  warn: () => undefined,
});

describe('gradeDue', () => {
  it('reads the candles around the hour, grades once and does not read again for a graded note', async () => {
    const { coingecko, calls } = source(() => around(100, 102));
    const d = deps(coingecko);
    const first = await gradeDue([note], d);
    const second = await gradeDue([note], d);

    expect(first.grades).toHaveLength(1);
    expect(first.grades[0]).toMatchObject({
      noteId: 'note1',
      expected: { direction: 'up', band: 'small' },
      outcome: { status: 'graded', directionHit: true },
      source: { provider: 'coingecko', url: expect.stringContaining(POOL) },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1]).toMatchObject({
      timeframe: 'minute',
      aggregate: 5,
      beforeTimestamp: NOTED_SEC + settings.delaySec + 1,
    });
    expect(second.grades).toHaveLength(0);
  });

  it('keeps a note that is too young for later, without calling the API', async () => {
    const { coingecko, calls } = source(() => around(100, 102));
    const early = new Date(READY.getTime() - 1000);
    const run = await gradeDue([note], deps(coingecko, early));
    expect(run).toMatchObject({ waiting: 1, grades: [] });
    expect(calls).toHaveLength(0);
  });

  it('stores an ungraded note with its reason, since the candles of a past hour never come later', async () => {
    const { coingecko } = source(() => []);
    const d = deps(coingecko);
    const run = await gradeDue([note], d);
    expect(run.grades[0]?.outcome).toEqual({ status: 'ungraded', reason: 'start_missing' });
    expect(await d.store.has('note1')).toBe(true);
  });

  it('retries a note whose candles could not be read, and skips one that has none recorded', async () => {
    const failing = source(() => new Error('boom'));
    const failed = await gradeDue([note], deps(failing.coingecko));
    expect(failed).toMatchObject({ failed: 1, grades: [] });

    const missing = source(() => new FixtureMissingError('none'));
    const skipped = await gradeDue([note], deps(missing.coingecko));
    expect(skipped).toMatchObject({ skipped: 1, failed: 0 });
  });

  it('ignores a note with no expectation', async () => {
    const { coingecko, calls } = source(() => around(100, 102));
    const run = await gradeDue([{ ...note, expectation: undefined }], deps(coingecko));
    expect(run.grades).toHaveLength(0);
    expect(calls).toHaveLength(0);
  });
});

describe('grade store', () => {
  let dir = '';
  afterEach(async () => dir && (await rm(dir, { recursive: true, force: true })));

  it('keeps a grade on disk and reads it back, and skips a file that is not a grade', async () => {
    dir = await mkdtemp(join(tmpdir(), 'grades-'));
    const store = createGradeStore({ dataDir: dir, grade: config.grade }, () => undefined);
    const { coingecko } = source(() => around(100, 102));
    const [grade] = (await gradeDue([note], { ...deps(coingecko), store })).grades;
    expect(grade).toBeDefined();
    expect(await store.has('note1')).toBe(true);
    expect(await store.has('other')).toBe(false);
    expect(await store.list()).toEqual([grade]);
  });
});

describe('grader in demo mode', () => {
  it('grades the recorded notes from the recorded candles, and leaves a note whose hour is not recorded out', async () => {
    const demo = loadConfig({ MOVERS_DATA_DIR: await mkdtemp(join(tmpdir(), 'grader-')) });
    const grades = await createGrader(demo).list();
    expect(grades.length).toBeGreaterThan(0);
    for (const grade of grades) {
      expect(grade.outcome.status).toBe('graded');
      expect(grade.source.url).toMatch(/^https:\/\/www\.geckoterminal\.com\/solana\/pools\//);
    }
  });
});
