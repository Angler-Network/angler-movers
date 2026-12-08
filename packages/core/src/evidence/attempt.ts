import type { Source } from '../model.ts';

export type Context = {
  /** Fetch time of the whole collection, stored in every source. */
  at: string;
  warn: (message: string) => void;
};

/** Error name and HTTP status only: both are key-free, and a 429 stays apart from schema drift. */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const status = 'status' in error && typeof error.status === 'number' ? ` ${error.status}` : '';
  return `${error.name}${status}`;
}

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
    ctx.warn(`Evidence source failed: ${provider} ${call} (${describeError(error)})`);
    return undefined;
  }
}
