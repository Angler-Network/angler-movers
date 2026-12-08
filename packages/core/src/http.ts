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

const TIMEOUT_MS = 15_000;

/** Fetches JSON and validates it at the boundary. `endpoint` is a key-free label for errors. */
export async function fetchJson<T extends z.ZodType>(
  url: string,
  schema: T,
  endpoint: string,
  init: RequestInit = {},
): Promise<z.infer<T>> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new HttpError(response.status, endpoint);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new SchemaError(`Unexpected response from ${endpoint}: ${parsed.error.message}`);
  }
  return parsed.data;
}
