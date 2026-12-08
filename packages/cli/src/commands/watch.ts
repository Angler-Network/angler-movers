import { setTimeout as sleep } from 'node:timers/promises';
import {
  type Config,
  DemoFixtureError,
  errorName,
  type Move,
  MoveSkippedError,
  MS_PER_SEC,
  type Pipeline,
} from '@angler-movers/core';
import { deliver } from '../adapters/index.ts';
import type { Log } from '../log.ts';
import { noteLine } from './lines.ts';

class WatchFailedError extends Error {
  override name = 'WatchFailedError';
}

/** True when the move is done: it has a stored note, or demo mode has nothing recorded for it. */
async function explainOne(
  config: Config,
  pipeline: Pipeline,
  move: Move,
  log: Log,
): Promise<boolean> {
  try {
    const note = await pipeline.explainMove(move);
    if (!note) {
      log.warn(`watch: no grounded note for ${move.token.symbol}`);
      return false;
    }
    log.out(noteLine(note));
    await deliver(config, note, (text) => log.warn(`watch: ${text}`));
    return true;
  } catch (error) {
    if (error instanceof MoveSkippedError) {
      log.warn(`watch: skipped ${move.token.symbol}: ${error.message}`);
      return true;
    }
    if (error instanceof DemoFixtureError) {
      log.warn(`watch: skipped ${move.token.symbol}: nothing recorded in demo mode`);
      return true;
    }
    log.warn(`watch: failed ${move.token.symbol}: ${errorName(error)}`);
    return false;
  }
}

/** A move is committed only when it is done, so a failed one comes back on the next pass. */
async function pass(config: Config, pipeline: Pipeline, log: Log): Promise<number> {
  const detection = await pipeline.detect(log.warn);
  let failed = 0;
  for (const move of detection.moves) {
    if (await explainOne(config, pipeline, move, log)) await detection.commit(move);
    else failed++;
  }
  return failed;
}

/**
 * Runs the detector every interval until `signal` aborts. A failed pass or move is reported and the
 * loop goes on. `once` runs a single pass and throws if any move failed, so a script sees it.
 * `grade` runs after each pass; it must handle its own errors.
 */
export async function watch(
  config: Config,
  pipeline: Pipeline,
  log: Log,
  {
    once,
    signal,
    grade,
  }: { once: boolean; signal: AbortSignal; grade?: (signal: AbortSignal) => Promise<void> },
): Promise<void> {
  const delayMs = config.detector.intervalSec * MS_PER_SEC;
  do {
    let failed = 0;
    try {
      failed = await pass(config, pipeline, log);
    } catch (error) {
      if (once) throw error;
      log.warn(`watch: pass failed: ${errorName(error)}`);
    }
    await grade?.(signal);
    if (once) {
      if (failed > 0) throw new WatchFailedError(`${failed} move(s) could not be explained.`);
      return;
    }
    await sleep(delayMs, undefined, { signal }).catch(() => undefined);
  } while (!signal.aborted);
}
