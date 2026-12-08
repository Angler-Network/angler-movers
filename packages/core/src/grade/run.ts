import type { Config } from '../config.ts';
import { sourceOf } from '../evidence/coingecko-items.ts';
import type { Move } from '../model.ts';
import { type CoingeckoSource, isMissing } from '../sources/coingecko/index.ts';
import type { Expectation } from './expectation-schema.ts';
import type { Candle } from './grade.ts';
import { gradeReaction, readyAt } from './grade.ts';
import type { Grade } from './grade-schema.ts';
import type { GradeStore } from './store.ts';

/** What the grader needs of a note: a stored note and a recorded demo note both fit. */
export type GradableNote = {
  id: string;
  move: Pick<Move, 'token'>;
  expectation?: Expectation | undefined;
};

export type GradeRun = {
  /** The grades this run stored. */
  grades: Grade[];
  /** Notes not yet old enough to grade. */
  waiting: number;
  /** Notes whose candles are not available (demo mode: none recorded). */
  skipped: number;
  /** Notes whose candles could not be read; they are tried again next run. */
  failed: number;
};

type Deps = {
  config: Pick<Config, 'grade'>;
  coingecko: Pick<CoingeckoSource, 'ohlcv'>;
  store: GradeStore;
  now: Date;
  /** When the candles of a token were read: the recording time in demo mode, `now` in live mode. */
  readAt: (mint: string) => Date;
  warn: (message: string) => void;
};

/** Candles from before the note to the end of the graded hour, with a margin for the age limit. */
export function candleLimit({ delaySec, maxCandleAgeSec, candleSec }: Config['grade']): number {
  const margin = 3;
  return Math.ceil((delaySec + maxCandleAgeSec) / candleSec) + margin;
}

export function candleRequest(grade: Config['grade'], notedAt: string) {
  return {
    timeframe: 'minute',
    aggregate: grade.candleMinutes,
    limit: candleLimit(grade),
    beforeTimestamp: Math.floor(Date.parse(notedAt) / 1000) + grade.delaySec + 1,
  } as const;
}

/**
 * Grades every note that has an expectation, no grade yet and is old enough. A grade is stored once:
 * an ungraded one too, because the candles of a past hour never come later.
 */
export async function gradeDue(notes: readonly GradableNote[], deps: Deps): Promise<GradeRun> {
  const { config, coingecko, store, now, readAt, warn } = deps;
  const run: GradeRun = { grades: [], waiting: 0, skipped: 0, failed: 0 };
  for (const note of notes) {
    const { expectation } = note;
    if (!expectation || (await store.has(note.id))) continue;
    if (now < readyAt(expectation, config.grade)) {
      run.waiting++;
      continue;
    }
    try {
      const response = await coingecko.ohlcv(
        expectation.pool,
        candleRequest(config.grade, expectation.at),
      );
      const candles: readonly Candle[] = response.data.data.attributes.ohlcv_list;
      const graded = gradeReaction(expectation, candles, now, config.grade);
      if (graded.status === 'too_young') continue;
      const { symbol, name, mint } = note.move.token;
      const grade: Grade = {
        noteId: note.id,
        token: { symbol, name, mint },
        pool: expectation.pool,
        notedAt: expectation.at,
        gradedHour: new Date(
          Date.parse(expectation.at) + config.grade.delaySec * 1000,
        ).toISOString(),
        gradedAt: now.toISOString(),
        expected: {
          direction: expectation.direction,
          band: expectation.band,
          flatPct: expectation.thresholds.flatPct,
          largePct: expectation.thresholds.largePct,
        },
        candleSec: config.grade.candleSec,
        source: sourceOf(response, readAt(note.move.token.mint).toISOString()),
        outcome: graded,
      };
      await store.save(grade);
      run.grades.push(grade);
    } catch (error) {
      if (isMissing(error)) run.skipped++;
      else {
        run.failed++;
        warn(
          `grade: failed ${note.move.token.symbol}: ${error instanceof Error ? error.name : 'Error'}`,
        );
      }
    }
  }
  return run;
}
