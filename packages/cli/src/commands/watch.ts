import { setTimeout as sleep } from 'node:timers/promises';
import {
  type Config,
  DemoFixtureError,
  type Move,
  type Note,
  type Pipeline,
} from '@angler-movers/core';
import { enabledChannels } from '../adapters/index.ts';
import { noteLine } from './notes.ts';

type Log = { out: (text: string) => void; warn: (text: string) => void };

export class WatchFailedError extends Error {
  override name = 'WatchFailedError';
}

/** The one place a finished note leaves the process: every enabled channel gets it. */
async function deliver(config: Config, note: Note, log: Log): Promise<void> {
  for (const channel of enabledChannels(config)) {
    const result = await channel.send(note);
    if (!result.ok) log.warn(`watch: ${channel.name} failed: ${result.error}`);
  }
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
    await deliver(config, note, log);
    return true;
  } catch (error) {
    if (error instanceof DemoFixtureError) {
      log.warn(`watch: skipped ${move.token.symbol}: nothing recorded in demo mode`);
      return true;
    }
    log.warn(
      `watch: failed ${move.token.symbol}: ${error instanceof Error ? error.name : 'Error'}`,
    );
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
  const delayMs = config.detector.intervalSec * 1000;
  do {
    let failed = 0;
    try {
      failed = await pass(config, pipeline, log);
    } catch (error) {
      if (once) throw error;
      log.warn(`watch: pass failed: ${error instanceof Error ? error.name : 'Error'}`);
    }
    await grade?.(signal);
    if (once) {
      if (failed > 0) throw new WatchFailedError(`${failed} move(s) could not be explained.`);
      return;
    }
    await sleep(delayMs, undefined, { signal }).catch(() => undefined);
  } while (!signal.aborted);
}
