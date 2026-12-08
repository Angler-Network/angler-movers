import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { FixtureMissingError } from '../fixtures.ts';
import { HttpError } from '../http.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { createGrader } from './grader.ts';
import { type GradableNote, GradeConfigError, gradeDue } from './run.ts';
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
  const coingecko: Pick<CoingeckoSource, 'ohlcv' | 'poolPageUrl'> = {
    poolPageUrl: (pool) => `https://www.geckoterminal.com/solana/pools/${pool}`,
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

const deps = (coingecko: Pick<CoingeckoSource, 'ohlcv' | 'poolPageUrl'>, now = READY) => ({
  config,
  coingecko,
  store: createMemoryGradeStore(),
  now,
  readAt: () => now,
  attempts: new Map<string, number>(),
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

  it('retries a note whose candles could not be read, and stores it ungraded after the attempt cap', async () => {
    const failing = source(() => new Error('boom'));
    const d = deps(failing.coingecko);
    for (let attempt = 1; attempt < config.grade.maxAttempts; attempt++) {
      expect(await gradeDue([note], d)).toMatchObject({ failed: 1, grades: [] });
    }
    const last = await gradeDue([note], d);
    expect(last.grades[0]?.outcome).toEqual({ status: 'ungraded', reason: 'read_failed' });
    expect(await d.store.has('note1')).toBe(true);
    const calls = failing.calls.length;
    await gradeDue([note], d);
    expect(failing.calls).toHaveLength(calls);
  });

  it('stores a pool that Coingecko no longer has as ungraded at once, and reads nothing again', async () => {
    const gone = source(() => new HttpError(404, '/x'));
    const d = deps(gone.coingecko);
    const run = await gradeDue([note], d);
    expect(run.grades[0]?.outcome).toEqual({ status: 'ungraded', reason: 'pool_not_found' });
    expect(run.grades[0]?.source.url).toContain(POOL);
    await gradeDue([note], d);
    expect(gone.calls).toHaveLength(1);
  });

  it('reads at most the configured number of notes per run and leaves the rest for the next', async () => {
    const { coingecko, calls } = source(() => around(100, 102));
    const many = Array.from({ length: config.grade.maxPerRun + 2 }, (_, i) => ({
      ...note,
      id: `note${i}`,
    }));
    const d = deps(coingecko);
    const first = await gradeDue(many, d);
    expect(first).toMatchObject({ deferred: 2 });
    expect(calls).toHaveLength(config.grade.maxPerRun);
    const second = await gradeDue(many, d);
    expect(second.grades).toHaveLength(2);
  });

  it('stops at an abort signal', async () => {
    const { coingecko, calls } = source(() => around(100, 102));
    const stop = new AbortController();
    stop.abort();
    expect((await gradeDue([note], { ...deps(coingecko), signal: stop.signal })).grades).toEqual(
      [],
    );
    expect(calls).toHaveLength(0);
  });

  it('skips a note with no recorded candles in demo mode, and fails loudly when they are recorded for another size', async () => {
    const missing = source(() => new FixtureMissingError('none'));
    expect(await gradeDue([note], deps(missing.coingecko))).toMatchObject({ skipped: 1 });
    await expect(
      gradeDue([note], { ...deps(missing.coingecko), recorded: () => true }),
    ).rejects.toThrow(GradeConfigError);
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
