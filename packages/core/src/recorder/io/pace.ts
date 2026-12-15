import type { Config } from '../../config/config.ts';
import { HttpError } from '../../util/net/http.ts';

const TOO_MANY_REQUESTS = 429;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs one task at a time, pauses after each, and retries a task that fails with HTTP 429. */
export type Pacer = <T>(task: () => Promise<T>) => Promise<T>;

/**
 * One pacer serves every recorded API, so the whole run makes one request at a time. A task that
 * fails with 429 waits `retryWaitMs` and runs again, `maxRetries` times at most; any other
 * failure goes to the caller at once.
 */
export function createPacer({
  requestDelayMs,
  retryWaitMs,
  maxRetries,
}: Config['recorder']): Pacer {
  let queue: Promise<unknown> = Promise.resolve();

  async function withRetry<T>(task: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await task();
      } catch (error) {
        const limited = error instanceof HttpError && error.status === TOO_MANY_REQUESTS;
        if (!limited || attempt >= maxRetries) throw error;
        await sleep(retryWaitMs);
      }
    }
  }

  return (task) => {
    const run = queue.then(() => withRetry(task));
    queue = run.then(
      () => sleep(requestDelayMs),
      () => sleep(requestDelayMs),
    );
    return run;
  };
}
