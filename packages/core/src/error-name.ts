/**
 * The name of an error, for a log line. A message can carry a provider URL or a key, a name never
 * does, so a line that reports a failure names the error and nothing else.
 */
export function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'Error';
}
