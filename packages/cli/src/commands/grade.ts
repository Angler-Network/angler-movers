import { errorName, type Grader } from '@angler-movers/core';
import type { Log } from '../log.ts';
import { gradeLine, runLine } from './lines.ts';

/** Runs the grader and prints a line per new grade. */
async function gradeAndPrint(grader: Grader, log: Log, signal: AbortSignal) {
  const run = await grader.run({ warn: log.warn, signal });
  for (const item of run.grades) log.out(gradeLine(item));
  return run;
}

/** One grading run: a line per new grade and a summary line. */
export async function grade(grader: Grader, log: Log, signal: AbortSignal): Promise<void> {
  log.out(runLine(await gradeAndPrint(grader, log, signal)));
}

/** The grading pass of `movers watch`: a failure is reported and never stops the watch. */
export async function gradingPass(grader: Grader, log: Log, signal: AbortSignal): Promise<void> {
  try {
    await gradeAndPrint(grader, log, signal);
  } catch (error) {
    log.warn(`grade: pass failed: ${errorName(error)}`);
  }
}
