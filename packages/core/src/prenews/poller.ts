import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { type BufferState, readBuffer, writeBuffer } from './buffer-file.ts';
import { type PollDeps, pollOnce } from './poll.ts';
import type { PoolRef } from './scope.ts';
import { MS_PER_SEC } from './time.ts';

/**
 * Polls the pools of `scope()` every `pollIntervalSec` until `signal` aborts, and keeps the buffer
 * in the data dir. A failed pass is reported and the loop goes on. `onPass` gets the buffer after
 * each pass, so a reader of the buffer needs no second loop or second read of the file.
 */
export async function runTradePoller(
  deps: PollDeps,
  scope: () => Promise<PoolRef[]>,
  signal: AbortSignal,
  onPass?: (state: BufferState) => Promise<void>,
): Promise<void> {
  const { config, warn } = deps;
  const path = join(config.dataDir, config.prenews.bufferFile);
  let state = await readBuffer(path, warn);
  while (!signal.aborted) {
    try {
      state = await pollOnce(state, await scope(), deps);
      await writeBuffer(path, state);
    } catch (error) {
      warn(`Trade buffer: pass failed (${error instanceof Error ? error.name : 'error'})`);
    }
    try {
      await onPass?.(state);
    } catch (error) {
      warn(
        `Trade buffer: after-pass step failed (${error instanceof Error ? error.name : 'error'})`,
      );
    }
    await sleep(config.prenews.pollIntervalSec * MS_PER_SEC, undefined, { signal }).catch(
      () => undefined,
    );
  }
}
