import type { Grade, GradeRun, Grader } from '@angler-movers/core';

type Log = { out: (text: string) => void; warn: (text: string) => void };

const signed = (pct: number) => `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`;

export function gradeLine({ token, expected, outcome, noteId }: Grade): string {
  const expectation = `expected ${expected.direction}/${expected.band}`;
  const result =
    outcome.status === 'graded'
      ? `realized ${signed(outcome.returnPct)} ${outcome.realizedDirection}/${outcome.realizedBand}, direction ${outcome.directionHit ? 'hit' : 'miss'}, band ${outcome.bandHit ? 'hit' : 'miss'}`
      : `ungraded: ${outcome.reason}`;
  return `${token.symbol}  ${expectation}  ${result}  ${noteId}`;
}

export function runLine({ grades, waiting, skipped, failed }: GradeRun): string {
  return `grade: ${grades.length} graded, ${waiting} waiting, ${skipped} without candles, ${failed} failed`;
}

/** One grading run: a line per new grade and a summary line. */
export async function grade(grader: Grader, log: Log): Promise<void> {
  const run = await grader.run(log.warn);
  for (const item of run.grades) log.out(gradeLine(item));
  log.out(runLine(run));
}

/** The grading pass of `movers watch`: a failure is reported and never stops the watch. */
export async function gradingPass(grader: Grader, log: Log): Promise<void> {
  try {
    const run = await grader.run(log.warn);
    for (const item of run.grades) log.out(gradeLine(item));
  } catch (error) {
    log.warn(`grade: pass failed: ${error instanceof Error ? error.name : 'Error'}`);
  }
}
