/**
 * The answers of `read`, by `keyOf` its arguments, kept for the run. A failure is not kept. The
 * arguments go to `read` whole: dropping one (as the `withToken` option of the pools) changes the answer.
 */
export function once<A extends unknown[], R>(
  read: (...args: A) => Promise<R>,
  keyOf: (...args: A) => string,
): (...args: A) => Promise<R> {
  const answers = new Map<string, Promise<R>>();
  return (...args) => {
    const key = keyOf(...args);
    const known = answers.get(key);
    if (known) return known;
    const next = read(...args).catch((error: unknown) => {
      answers.delete(key);
      throw error;
    });
    answers.set(key, next);
    return next;
  };
}
