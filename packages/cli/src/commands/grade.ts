import {
  type Config,
  countOlder,
  errorName,
  type FollowUps,
  type Grader,
  OUTCOME_TEXT,
} from '@angler-movers/core';
import type { Log } from '../log.ts';
import { gradeLine, legendLines, runLine } from './lines.ts';

/** Runs the grader and prints a line per new grade. */
async function gradeAndPrint(grader: Grader, log: Log, signal: AbortSignal) {
  const run = await grader.run({ warn: log.warn, signal });
  for (const item of run.grades) log.out(gradeLine(item));
  return run;
}

/** One grading run: a line per new grade and a summary line. */
export async function grade(
  grader: Grader,
  config: Config,
  log: Log,
  signal: AbortSignal,
): Promise<void> {
  const run = await gradeAndPrint(grader, log, signal);
  log.out(runLine(run, (await countOlder(config)).notes));
  if (run.grades.length > 0) {
    for (const line of legendLines(config.backtest, config.demoMode)) log.out(line);
  }
}

/** The grading pass of `movers watch`: a failure is reported and never stops the watch. */
export async function gradingPass(grader: Grader, log: Log, signal: AbortSignal): Promise<void> {
  try {
    await gradeAndPrint(grader, log, signal);
  } catch (error) {
    log.warn(`grade: pass failed: ${errorName(error)}`);
  }
}

/** The one-hour check of notes with no matching Angler news, after each grading pass of `movers watch`. */
export async function followUpPass(followUps: FollowUps, log: Log, signal: AbortSignal) {
  try {
    const run = await followUps.run({ warn: log.warn, signal });
    for (const item of run.checked) {
      log.out(`follow-up: ${item.noteId} ${OUTCOME_TEXT[item.outcome]}`);
    }
  } catch (error) {
    log.warn(`follow-up: pass failed: ${errorName(error)}`);
  }
}
