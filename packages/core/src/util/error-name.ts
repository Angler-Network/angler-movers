import { SchemaError } from './net/http.ts';

/**
 * The name of an error and its HTTP status, for a log line. A message can carry a provider URL or
 * a key, a name and a status never do, so a line that reports a failure names the error and
 * nothing else. The status keeps a 429 apart from a 401 and from schema drift, and a schema error
 * adds the fields that failed: they come from the schema, not from the answer.
 */
export function errorName(error: unknown): string {
  if (!(error instanceof Error)) return 'Error';
  const status = 'status' in error && typeof error.status === 'number' ? ` ${error.status}` : '';
  const fields =
    error instanceof SchemaError && error.fields.length > 0 ? ` at ${error.fields.join(', ')}` : '';
  return `${error.name}${status}${fields}`;
}
