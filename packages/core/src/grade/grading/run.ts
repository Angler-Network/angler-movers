import type { Config } from '../../config/config.ts';
import type { Move, Source } from '../../data-model.ts';
import { sourceOf } from '../../evidence/items/source.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { errorName } from '../../util/error-name.ts';
import { FixtureMissingError } from '../../util/files/fixtures.ts';
import { HttpError } from '../../util/net/http.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import type { Expectation } from '../schema/expectation-schema.ts';
import type { Grade, Outcome } from '../schema/grade-schema.ts';
import type { Candle } from './grade.ts';
import { gradeReaction, readyAt } from './grade.ts';
import type { GradeStore } from './store.ts';

const NOT_FOUND = 404;

/** A demo set that records the candles of a token, but not for the configured candle size. */
export class GradeConfigError extends Error {
  override name = 'GradeConfigError';
}

/** What the grader needs of a note: a stored note and a recorded demo note both fit. */
export type GradableNote = {
  id: string;
  move: Pick<Move, 'token'>;
  /** The format of the note: its grade carries it, so the page shows a grade exactly when it shows the note. */
  format: number;
  expectation?: Expectation | undefined;
};

export type GradeRun = {
  /** The grades this run stored. */
  grades: Grade[];
  /** Notes not yet old enough to grade. */
  waiting: number;
  /** Notes left for the next run because this one reached `GRADE_MAX_PER_RUN` reads. */
  deferred: number;
  /** Notes whose candles are not available (demo mode: none recorded). */
  skipped: number;
  /** Notes whose candles could not be read; they are tried again next run. */
  failed: number;
  /** Notes with a grade stored by an earlier run. With `grades`, every graded note. */
  earlier: number;
  /** Notes with no expectation (the latest trades disagreed with the move): never graded. */
  noExpectation: number;
};

type Deps = {
  config: Pick<Config, 'grade'> & { coingecko: Pick<Config['coingecko'], 'network'> };
  coingecko: Pick<CoingeckoSource, 'ohlcv' | 'poolPageUrl'>;
  store: GradeStore;
  now: Date;
  /** When the candles of a token were read: the recording time in demo mode, `now` in live mode. */
  readAt: (mint: string) => Date;
  /** Failed reads per note across runs; the caller keeps it for the life of the process. */
  attempts: Map<string, number>;
  /** Demo mode: true for a token whose candles the manifest says were recorded. */
  recorded?: ((mint: string) => boolean) | undefined;
  signal?: AbortSignal | undefined;
  warn: (message: string) => void;
};

/** Candles from before the note to the end of the graded hour, with a margin for the age limit. */
function candleLimit({
  delaySec,
  maxCandleAgeSec,
  candleSec,
  candleLimitMargin,
}: Config['grade']): number {
  return Math.ceil((delaySec + maxCandleAgeSec) / candleSec) + candleLimitMargin;
}

export function candleRequest(grade: Config['grade'], notedAt: string) {
  return {
    timeframe: 'minute',
    aggregate: grade.candleMinutes,
    limit: candleLimit(grade),
    beforeTimestamp: Math.floor(Date.parse(notedAt) / MS_PER_SEC) + grade.delaySec + 1,
  } as const;
}

function buildGrade(
  note: GradableNote,
  expectation: Expectation,
  grade: Config['grade'],
  now: Date,
  source: Source,
  outcome: Outcome,
): Grade {
  const { symbol, name, mint } = note.move.token;
  const base = {
    noteId: note.id,
    token: { symbol, name, mint },
    pool: expectation.pool,
    notedAt: expectation.at,
    gradedHour: new Date(Date.parse(expectation.at) + grade.delaySec * MS_PER_SEC).toISOString(),
    gradedAt: now.toISOString(),
    candleSec: grade.candleSec,
    source,
    outcome,
    format: note.format,
  };
  if (expectation.rule === 'momentum_flow') {
    return {
      ...base,
      expected: {
        ...expectation.thresholds,
        direction: expectation.direction,
        band: expectation.band,
      },
    };
  }
  const { size, risk, direction } = expectation;
  return {
    ...base,
    expected: {
      rule: expectation.rule,
      model: expectation.model,
      moveDirection: expectation.moveDirection,
      edges: expectation.edges,
      ...(size && { size: size.predicted }),
      ...(risk && { risk: risk.predicted }),
      ...(direction && { direction: direction.call }),
    },
  };
}

/**
 * Counts every note it is given once, by state: graded (earlier or now), waiting, deferred, without
 * candles, failed, or without an expectation. Grades every note that has an expectation, no grade yet and is old enough, at most
 * `GRADE_MAX_PER_RUN` reads per run. A grade is stored once: an ungraded one too, because the
 * candles of a past hour never come later. A pool that CoinGecko no longer has, and a read that
 * failed `GRADE_MAX_ATTEMPTS` runs in a row, end as ungraded, so no note is read forever.
 */
export async function gradeDue(notes: readonly GradableNote[], deps: Deps): Promise<GradeRun> {
  const { config, coingecko, store, now, readAt, attempts, recorded, signal, warn } = deps;
  const run: GradeRun = {
    grades: [],
    waiting: 0,
    deferred: 0,
    skipped: 0,
    failed: 0,
    earlier: 0,
    noExpectation: 0,
  };
  let reads = 0;

  const keep = async (
    note: GradableNote,
    expectation: Expectation,
    source: Source,
    outcome: Outcome,
  ) => {
    const grade = buildGrade(note, expectation, config.grade, now, source, outcome);
    await store.save(grade);
    run.grades.push(grade);
  };
  /** The page and route of a pool that gave no response to cite. */
  const unreadSource = (pool: string): Source =>
    sourceOf(
      {
        endpoint: `/onchain/networks/${config.coingecko.network}/pools/${pool}/ohlcv/minute`,
        pageUrl: coingecko.poolPageUrl(pool),
      },
      now.toISOString(),
    );

  for (const note of notes) {
    if (signal?.aborted) break;
    const { expectation } = note;
    if (!expectation) {
      run.noExpectation++;
      continue;
    }
    if (await store.has(note.id)) {
      run.earlier++;
      continue;
    }
    if (now < readyAt(expectation, config.grade)) {
      run.waiting++;
      continue;
    }
    if (reads >= config.grade.maxPerRun) {
      run.deferred++;
      continue;
    }
    reads++;
    const { symbol, mint } = note.move.token;
    try {
      const response = await coingecko.ohlcv(
        expectation.pool,
        candleRequest(config.grade, expectation.at),
      );
      const candles: readonly Candle[] = response.data.data.attributes.ohlcv_list;
      const graded = gradeReaction(expectation, candles, now, config.grade);
      if (graded.status === 'too_young') {
        run.waiting++;
        continue;
      }
      await keep(note, expectation, sourceOf(response, readAt(mint).toISOString()), graded);
      attempts.delete(note.id);
    } catch (error) {
      if (error instanceof HttpError && error.status === NOT_FOUND) {
        await keep(note, expectation, unreadSource(expectation.pool), {
          status: 'ungraded',
          reason: 'pool_not_found',
        });
      } else if (error instanceof FixtureMissingError) {
        if (!recorded?.(mint)) {
          run.skipped++;
          continue;
        }
        throw new GradeConfigError(
          `${symbol}: candles are recorded, but not for GRADE_CANDLE_MINUTES=${config.grade.candleMinutes}. Set it to the recorded size or record the set again.`,
        );
      } else {
        const failures = (attempts.get(note.id) ?? 0) + 1;
        attempts.set(note.id, failures);
        warn(`grade: failed ${symbol}: ${errorName(error)}`);
        if (failures >= config.grade.maxAttempts) {
          await keep(note, expectation, unreadSource(expectation.pool), {
            status: 'ungraded',
            reason: 'read_failed',
          });
          attempts.delete(note.id);
        } else run.failed++;
      }
    }
  }
  return run;
}
