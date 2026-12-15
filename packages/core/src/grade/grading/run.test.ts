import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { NOTE_FORMATS } from '../../store/format.ts';
import {
  around,
  callsExpectation,
  config,
  expectation,
  NOTED_SEC,
  POOL,
  settings,
} from '../../testing/grade.ts';
import { FixtureMissingError } from '../../util/files/fixtures.ts';
import { HttpError } from '../../util/net/http.ts';
import { createGrader } from './grader.ts';
import { type GradableNote, GradeConfigError, gradeDue } from './run.ts';
import { createGradeStore, createMemoryGradeStore } from './store.ts';

const note: GradableNote = {
  id: 'note1',
  move: { token: { symbol: 'AAA', name: 'Aaa', mint: POOL } },
  format: NOTE_FORMATS.move,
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

  it('stores the calls a note stated with the edges and each realized class, and no band', async () => {
    const { coingecko } = source(() => around(100, 105));
    const stated: GradableNote = { ...note, id: 'calls1', expectation: callsExpectation() };
    const { grades } = await gradeDue([stated], deps(coingecko));

    expect(grades[0]).toMatchObject({
      noteId: 'calls1',
      expected: {
        rule: 'three_calls',
        model: 'test-model',
        edges: { flatPct: 0.5, largePct: 3, crashPct: 10 },
        size: 'large',
        risk: 'no_crash',
        direction: 'continued',
      },
      outcome: { status: 'graded', calls: { size: { hit: true }, direction: { hit: true } } },
    });
    expect(grades[0]?.expected).not.toHaveProperty('band');
  });

  it('stamps a grade with the format of its own note, so a note of an earlier version is graded as one', async () => {
    const { coingecko } = source(() => around(100, 102));
    const earlier: GradableNote = { ...note, id: 'old', format: NOTE_FORMATS.move - 1 };
    const { grades } = await gradeDue([earlier], deps(coingecko));
    expect(grades[0]?.format).toBe(NOTE_FORMATS.move - 1);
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

  it('stores a pool that CoinGecko no longer has as ungraded at once, and reads nothing again', async () => {
    const gone = source(() => new HttpError(404, '/x', 'coingecko'));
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

  it('counts every note once, so the counts add up to the notes given', async () => {
    const { coingecko } = source(() => around(100, 102));
    const d = deps(coingecko);
    await gradeDue([note], d);
    const notes: GradableNote[] = [
      note,
      { ...note, id: 'none', expectation: undefined },
      { ...note, id: 'new' },
    ];
    const run = await gradeDue(notes, d);
    expect(run).toMatchObject({ earlier: 1, noExpectation: 1, waiting: 0, deferred: 0 });
    expect(
      run.grades.length +
        run.earlier +
        run.noExpectation +
        run.waiting +
        run.deferred +
        run.skipped +
        run.failed,
    ).toBe(notes.length);
  });

  it('skips a note with no recorded candles in demo mode, and fails loudly when they are recorded for another size', async () => {
    const missing = source(() => new FixtureMissingError('none'));
    expect(await gradeDue([note], deps(missing.coingecko))).toMatchObject({ skipped: 1 });
    await expect(
      gradeDue([note], { ...deps(missing.coingecko), recorded: () => true }),
    ).rejects.toThrow(GradeConfigError);
  });
});

describe('grade store', () => {
  it('lists the grade written under an earlier note format, so a format bump never empties the track record', async () => {
    const { coingecko } = source(() => around(100, 102));
    const [grade] = (await gradeDue([note], deps(coingecko))).grades;
    const dataDir = await mkdtemp(join(tmpdir(), 'grade-store-'));
    const store = createGradeStore({ dataDir, grade: config.grade });
    await store.save({ ...(grade as NonNullable<typeof grade>), format: NOTE_FORMATS.move - 1 });

    expect((await store.list()).map((g) => g.noteId)).toEqual(['note1']);
  });
});

describe('grader in demo mode', () => {
  it('grades the recorded notes from the recorded candles: the calls come from the same file as the hour', async () => {
    const demo = loadConfig({ MOVERS_DATA_DIR: await mkdtemp(join(tmpdir(), 'grader-')) });
    const grades = await createGrader(demo).list();
    expect(grades.length).toBeGreaterThan(0);
    for (const grade of grades) {
      expect(grade.outcome.status).toBe('graded');
      expect(grade.expected).toMatchObject({ rule: 'three_calls', direction: 'unclear' });
      expect(grade.source.url).toMatch(/^https:\/\/www\.geckoterminal\.com\/solana\/pools\//);
    }
  });
});
