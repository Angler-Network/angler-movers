import { errorName } from '../error-name.ts';
import type { Source } from '../model.ts';

export type Context = {
  /** Fetch time of the whole collection, stored in every source. */
  at: string;
  warn: (message: string) => void;
};

/**
 * Runs one fetch. A failure drops that fetch and the collection goes on. The log names the provider,
 * the call and the kind of error. It never prints the error message: that can carry a URL or a key.
 */
export async function attempt<T>(
  provider: Source['provider'],
  call: string,
  ctx: Context,
  run: () => Promise<T>,
): Promise<T | undefined> {
  try {
    return await run();
  } catch (error) {
    ctx.warn(`Evidence source failed: ${provider} ${call} (${errorName(error)})`);
    return undefined;
  }
}
