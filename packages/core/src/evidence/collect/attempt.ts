import type { Source } from '../../data-model.ts';
import { errorName } from '../../util/error-name.ts';
import { failureLine } from '../../util/net/failure.ts';

export type Context = {
  /** Fetch time of the whole collection, stored in every source. */
  at: string;
  warn: (message: string) => void;
};

/**
 * Runs one fetch. A failure drops that fetch and the collection goes on. The log names the provider,
 * the call and, for a failed service call, the line that names the setting to check; for any other
 * error its kind. It never prints the error message: that can carry a URL or a key.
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
    const line = failureLine(error);
    ctx.warn(
      line
        ? `Evidence source failed: ${provider} ${call}. ${line}`
        : `Evidence source failed: ${provider} ${call} (${errorName(error)})`,
    );
    return undefined;
  }
}
