import type { z } from 'zod';

export class HttpError extends Error {
  override name = 'HttpError';
  readonly status: number;
  readonly endpoint: string;
  constructor(status: number, endpoint: string) {
    super(`HTTP ${status} from ${endpoint}`);
    this.status = status;
    this.endpoint = endpoint;
  }
}

export class SchemaError extends Error {
  override name = 'SchemaError';
}

/** Fetches JSON and validates it at the boundary. `endpoint` is a key-free label for errors. */
export async function fetchJson<T extends z.ZodType>(
  url: string,
  schema: T,
  endpoint: string,
  timeoutMs: number,
  init: RequestInit = {},
): Promise<z.infer<T>> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  const response = await fetch(url, { ...init, signal });
  if (!response.ok) throw new HttpError(response.status, endpoint);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new SchemaError(`Unexpected response from ${endpoint}: ${parsed.error.message}`);
  }
  return parsed.data;
}
