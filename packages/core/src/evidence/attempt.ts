import type { Source } from '../model.ts';

export type Context = {
  /** Fetch time of the whole collection, stored in every source. */
  at: string;
  warn: (message: string) => void;
};

/**
 * Runs one fetch. A failure drops that fetch and the collection goes on. The log names the provider
 * only: an error message can carry a URL or a key.
 */
export async function attempt<T>(
  provider: Source['provider'],
  ctx: Context,
  run: () => Promise<T>,
): Promise<T | undefined> {
  try {
    return await run();
  } catch {
    ctx.warn(`Evidence source failed: ${provider}`);
    return undefined;
  }
}
