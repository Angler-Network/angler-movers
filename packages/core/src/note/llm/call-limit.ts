/**
 * At most `max` model calls at once in this process. A call over the limit waits for a free place
 * and runs when one opens, first come first served; it never fails for the limit. One limiter is
 * shared by every model of the process, so the watcher, the CLI and the web routes count together.
 */
export interface CallLimit {
  run<T>(call: () => Promise<T>): Promise<T>;
  /** Calls running now and calls waiting, for a test or a log. */
  load(): { running: number; waiting: number };
}

export function createCallLimit(max: number): CallLimit {
  let running = 0;
  const waiting: (() => void)[] = [];
  const release = () => {
    running -= 1;
    const next = waiting.shift();
    if (next) {
      running += 1;
      next();
    }
  };
  return {
    async run(call) {
      if (running < max) running += 1;
      else await new Promise<void>((resolve) => waiting.push(resolve));
      try {
        return await call();
      } finally {
        release();
      }
    },
    load: () => ({ running, waiting: waiting.length }),
  };
}

let shared: { max: number; limit: CallLimit } | undefined;

/** The limiter of this process. The first caller sets its size; the settings of one process do not change. */
export function processCallLimit(max: number): CallLimit {
  if (!shared || shared.max !== max) shared = { max, limit: createCallLimit(max) };
  return shared.limit;
}
