import type { z } from 'zod';

/** The outside services the agent calls. `failureLine` names each one in an error. */
export type Service = 'coingecko' | 'angler' | 'solana' | 'llm';

export class HttpError extends Error {
  override name = 'HttpError';
  readonly status: number;
  readonly endpoint: string;
  readonly service: Service;
  constructor(status: number, endpoint: string, service: Service) {
    super(`HTTP ${status} from ${endpoint}`);
    this.status = status;
    this.endpoint = endpoint;
    this.service = service;
  }
}

/** No answer at all: the host is down or wrong, the network is cut, or the call timed out. */
export class UnreachableError extends Error {
  override name = 'UnreachableError';
  readonly service: Service;
  constructor(service: Service) {
    super(`${service} could not be reached`);
    this.service = service;
  }
}

export class SchemaError extends Error {
  override name = 'SchemaError';
}

const SCHEMA_ISSUES_SHOWN = 3;

/** One line that names the failing fields: the Zod message is a multi-line JSON dump that a one-line error cuts at its first character. */
export function schemaError(endpoint: string, error: z.ZodError): SchemaError {
  const issues = error.issues
    .slice(0, SCHEMA_ISSUES_SHOWN)
    .map(({ path, message }) => `${path.join('.') || '(root)'}: ${message}`);
  return new SchemaError(`Unexpected response from ${endpoint}: ${issues.join('; ')}`);
}

/** Fetches JSON and validates it at the boundary. `endpoint` is a key-free label for errors. */
export async function fetchJson<T extends z.ZodType>(
  url: string,
  schema: T,
  endpoint: string,
  service: Service,
  timeoutMs: number,
  init: RequestInit = {},
): Promise<z.infer<T>> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  const response = await fetch(url, { ...init, signal }).catch((error: unknown) => {
    if (init.signal?.aborted) throw error;
    throw new UnreachableError(service);
  });
  if (!response.ok) throw new HttpError(response.status, endpoint, service);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw schemaError(endpoint, parsed.error);
  return parsed.data;
}
