import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { errorName } from '../../util/error-name.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import { type BufferState, readBuffer, writeBuffer } from './buffer-file.ts';
import { type PollDeps, pollOnce } from './poll.ts';
import type { PoolRef } from './scope.ts';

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
      warn(`Trade buffer: pass failed (${errorName(error)})`);
    }
    try {
      await onPass?.(state);
    } catch (error) {
      warn(`Trade buffer: after-pass step failed (${errorName(error)})`);
    }
    await sleep(config.prenews.pollIntervalSec * MS_PER_SEC, undefined, { signal }).catch(
      () => undefined,
    );
  }
}
