import { setTimeout as sleep } from 'node:timers/promises';
import { SERVER_ERROR, TOO_MANY_REQUESTS } from '../../util/net/failure.ts';
import { HttpError, UnreachableError } from '../../util/net/http.ts';

/** A failure that a short wait can cure: a rate limit, a server error, a call that timed out or a broken connection. */
export function isShortFailure(error: unknown): boolean {
  if (error instanceof HttpError) {
    return error.status === TOO_MANY_REQUESTS || error.status >= SERVER_ERROR;
  }
  return error instanceof UnreachableError;
}

/** Runs the call again once, after `delayMs`, when its first try fails in a way that can pass. */
export async function retryOnce<T>(run: () => Promise<T>, delayMs: number): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!isShortFailure(error)) throw error;
    await sleep(delayMs);
    return run();
  }
}
