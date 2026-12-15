import { MS_PER_SEC } from '../util/time.ts';

/** A preview is running, or one ended less than the cooldown ago. `retryInSec` is when to ask again. */
export class PreviewBusyError extends Error {
  override name = 'PreviewBusyError';
  readonly retryInSec: number;
  constructor(retryInSec: number) {
    super(`a wallet preview is busy, retry in ${retryInSec} s`);
    this.retryInSec = retryInSec;
  }
}

/**
 * One preview at a time, and a pause after each: the web preview spends the CoinGecko key that the
 * watchers share, and any visitor can start it. `enter` throws `PreviewBusyError` or returns the
 * function that ends the preview and starts the pause.
 */
export function createPreviewGate(cooldownSec: number, now: () => number = Date.now) {
  let running = false;
  let freeAt = 0;
  return {
    enter(): () => void {
      if (running) throw new PreviewBusyError(Math.max(cooldownSec, 1));
      const wait = freeAt - now();
      if (wait > 0) throw new PreviewBusyError(Math.ceil(wait / MS_PER_SEC));
      running = true;
      return () => {
        running = false;
        freeAt = now() + cooldownSec * MS_PER_SEC;
      };
    },
  };
}
