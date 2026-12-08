import { setTimeout as sleep } from 'node:timers/promises';
import type { Config, Note, Pipeline } from '@angler-movers/core';
import { enabledChannels } from '../adapters/index.ts';
import { noteLine } from './notes.ts';

type Log = { out: (text: string) => void; warn: (text: string) => void };

/** The one place a finished note leaves the process: every enabled channel gets it. */
async function deliver(config: Config, note: Note, log: Log): Promise<void> {
  for (const channel of enabledChannels(config)) {
    const result = await channel.send(note);
    if (!result.ok) log.warn(`watch: ${channel.name} failed: ${result.error}`);
  }
}

async function tick(config: Config, pipeline: Pipeline, log: Log): Promise<void> {
  const moves = await pipeline.detect(log.warn);
  for (const move of moves) {
    try {
      const note = await pipeline.explainMove(move);
      if (!note) {
        log.warn(`watch: no grounded note for ${move.token.symbol}`);
        continue;
      }
      log.out(noteLine(note));
      await deliver(config, note, log);
    } catch (error) {
      const name = error instanceof Error ? error.name : 'Error';
      log.warn(`watch: skipped ${move.token.symbol}: ${name}`);
    }
  }
}

/** Runs the detector every interval until `signal` aborts. `once` runs a single pass and returns. */
export async function watch(
  config: Config,
  pipeline: Pipeline,
  log: Log,
  { once, signal }: { once: boolean; signal: AbortSignal },
): Promise<void> {
  const delayMs = config.detector.intervalSec * 1000;
  do {
    try {
      await tick(config, pipeline, log);
    } catch (error) {
      if (once) throw error;
      log.warn(`watch: pass failed: ${error instanceof Error ? error.name : 'Error'}`);
    }
    if (once) return;
    await sleep(delayMs, undefined, { signal }).catch(() => undefined);
  } while (!signal.aborted);
}
