import { setTimeout as sleep } from 'node:timers/promises';
import {
  type Config,
  DemoFixtureError,
  type Move,
  MoveSkippedError,
  MS_PER_SEC,
  type Pipeline,
  type StatusRecorder,
} from '@angler-movers/core';
import { deliver } from '../adapters/index.ts';
import { errorText, secretsOf } from '../errors.ts';
import type { Log } from '../log.ts';
import { noteLine } from './lines.ts';

class WatchFailedError extends Error {
  override name = 'WatchFailedError';
}

/** The symbols of the moves that failed, by the cause in words: one cause is reported once per pass. */
type Failures = Map<string, string[]>;

/**
 * True when the move is done: it has a stored note, or demo mode has nothing recorded for it (its
 * symbol goes to `unrecorded`, reported once per pass). A failure goes to `failures`.
 */
async function explainOne(
  config: Config,
  pipeline: Pipeline,
  move: Move,
  log: Log,
  unrecorded: string[],
  failures: Failures,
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
      unrecorded.push(move.token.symbol);
      return true;
    }
    const cause = errorText(error, secretsOf(config));
    failures.set(cause, [...(failures.get(cause) ?? []), move.token.symbol]);
    return false;
  }
}

/** A move is committed only when it is done, so a failed one comes back on the next pass. */
/** The number of moves that failed and the number of tokens the scan looked at. */
async function pass(
  config: Config,
  pipeline: Pipeline,
  log: Log,
): Promise<{ failed: number; scanned: number }> {
  const detection = await pipeline.detect(log.warn);
  let failed = 0;
  const unrecorded: string[] = [];
  const failures: Failures = new Map();
  for (const move of detection.moves) {
    if (await explainOne(config, pipeline, move, log, unrecorded, failures)) {
      await detection.commit(move);
    } else failed++;
  }
  for (const [cause, symbols] of failures) {
    const [only] = symbols;
    log.warn(
      symbols.length === 1
        ? `watch: ${only} not explained: ${cause}`
        : `watch: ${symbols.length} moves not explained: ${cause}`,
    );
  }
  if (unrecorded.length > 0) {
    log.warn(
      `watch: skipped ${unrecorded.length} ${unrecorded.length === 1 ? 'mover' : 'movers'} with nothing recorded in demo mode: ${unrecorded.join(', ')}`,
    );
  }
  return { failed, scanned: detection.scannedTokens };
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
    status,
  }: {
    once: boolean;
    signal: AbortSignal;
    grade?: (signal: AbortSignal) => Promise<void>;
    /** Told at the end of each pass, so the web view can say when the agent last checked. */
    status?: StatusRecorder;
  },
): Promise<void> {
  const delayMs = config.detector.intervalSec * MS_PER_SEC;
  do {
    let failed = 0;
    try {
      const done = await pass(config, pipeline, log);
      failed = done.failed;
      await status?.pass(done.scanned);
    } catch (error) {
      if (once) throw error;
      log.warn(`watch: pass failed: ${errorText(error, secretsOf(config))}`);
    }
    await grade?.(signal);
    if (once) {
      if (failed > 0) throw new WatchFailedError(`${failed} move(s) could not be explained.`);
      return;
    }
    await sleep(delayMs, undefined, { signal }).catch(() => undefined);
  } while (!signal.aborted);
}
