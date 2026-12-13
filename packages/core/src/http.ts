import type { z } from 'zod';
import { reportService } from './status/observe.ts';

/** The outside services the agent calls. `failureLine` names each one in an error. */
export type Service = 'coingecko' | 'angler' | 'solana' | 'llm';

export class HttpError extends Error {
  override name = 'HttpError';
  readonly status: number;
  readonly endpoint: string;
  readonly service: Service;
  /** One sentence of the provider's own explanation, when its answer had one and it is safe to show. */
  readonly detail?: string;
  constructor(status: number, endpoint: string, service: Service, detail?: string) {
    super(`HTTP ${status} from ${endpoint}`);
    this.status = status;
    this.endpoint = endpoint;
    this.service = service;
    if (detail) this.detail = detail;
  }
}

/** No answer at all: the host is down or wrong, the network is cut, or the call timed out. */
export class UnreachableError extends Error {
  override name = 'UnreachableError';
  readonly service: Service;
  /** The call ran into its time limit, as against a host that is down. */
  readonly timedOut: boolean;
  /** What the network said, for the log: an error code and its message, never a URL or a key. */
  readonly detail: string | undefined;
  /** How long the call ran before it failed, ms. */
  readonly elapsedMs: number | undefined;
  constructor(
    service: Service,
    timedOut = false,
    { detail, elapsedMs }: { detail?: string; elapsedMs?: number } = {},
  ) {
    super(`${service} could not be reached`);
    this.service = service;
    this.timedOut = timedOut;
    this.detail = detail;
    this.elapsedMs = elapsedMs;
  }
}

export class SchemaError extends Error {
  override name = 'SchemaError';
  /** The schema paths that failed, never a value: a log line may name them. */
  readonly fields: readonly string[];
  constructor(message: string, fields: readonly string[] = []) {
    super(message);
    this.fields = fields;
  }
}

/** A 200 answer that is not JSON: a maintenance page or a proxy. `failureLine` words it without the route. */
export class NotJsonError extends SchemaError {
  override name = 'NotJsonError';
  readonly service: Service;
  constructor(endpoint: string, service: Service) {
    super(`Unexpected response from ${endpoint}: the answer is not JSON`);
    this.service = service;
  }
}

/** The answer is larger than the caller allows. The read stops there, so the body is never held whole. */
export class ResponseTooLargeError extends Error {
  override name = 'ResponseTooLargeError';
  readonly service: Service;
  constructor(service: Service) {
    super(`${service} answer is too large`);
    this.service = service;
  }
}

const SCHEMA_ISSUES_SHOWN = 3;

/** One line that names the failing fields: the Zod message is a multi-line JSON dump that a one-line error cuts at its first character. */
export function schemaError(endpoint: string, error: z.ZodError): SchemaError {
  const shown = error.issues.slice(0, SCHEMA_ISSUES_SHOWN);
  const issues = shown.map(({ path, message }) => `${path.join('.') || '(root)'}: ${message}`);
  return new SchemaError(
    `Unexpected response from ${endpoint}: ${issues.join('; ')}`,
    shown.map(({ path }) => path.join('.') || '(root)'),
  );
}

/** Reads the body in chunks and stops at `maxBytes`: a huge answer costs the cap, not its whole size. */
async function readCapped(response: Response, maxBytes: number, service: Service): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new ResponseTooLargeError(service);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** The deepest error code under a failed fetch (`UND_ERR_SOCKET`, `ECONNRESET`): a code, never a URL or a key. */
export function networkCode(error: unknown): string | undefined {
  let code: string | undefined;
  let current: unknown = error;
  for (let depth = 0; current && typeof current === 'object' && depth < CAUSE_DEPTH; depth++) {
    const { code: here, cause } = current as { code?: unknown; cause?: unknown };
    if (typeof here === 'string' && /^[A-Z0-9_]+$/.test(here)) code = here;
    current = cause;
  }
  return code;
}

const CAUSE_DEPTH = 4;
/**
 * A GET whose connection broke before any answer is sent again at once, on a new connection: a
 * server that closed an idle kept-alive socket makes the first try fail, not the service.
 */
const BROKEN_CONNECTION_RETRIES = 1;

const REFUSED_STATUSES: ReadonlySet<number> = new Set([401, 403, 429]);
const SERVER_ERROR = 500;

/** An HTTP status that says the service cannot be used now: a server error, a refused key or a limit. A 404 or 400 is an answer. */
export const showsFailure = (status: number): boolean =>
  status >= SERVER_ERROR || REFUSED_STATUSES.has(status);

/** A call that shows the service is not working for us: no answer, a server error, a refused key, a limit, or a body that is not what it promised. */
const noUsableAnswer = (error: unknown): boolean =>
  error instanceof UnreachableError ||
  error instanceof SchemaError ||
  (error instanceof HttpError && showsFailure(error.status));

/** How a call failed, in a few safe words for the health route: never a URL, a key or a body. */
export function failureKind(error: unknown): string {
  if (error instanceof HttpError) return `HTTP ${error.status}`;
  if (error instanceof UnreachableError) {
    if (error.timedOut) return 'timed out';
    return error.detail ? `no answer (${error.detail})` : 'no answer';
  }
  if (error instanceof NotJsonError) return 'answer not JSON';
  if (error instanceof SchemaError) return 'unexpected answer';
  return 'failed';
}

/** The service state a watcher keeps: a call that fails for another reason (a caller that stopped it) says nothing about it. */
function noteCall(service: Service, error?: unknown): void {
  if (error === undefined) reportService(service, true);
  else if (noUsableAnswer(error)) reportService(service, false, failureKind(error));
  else if (error instanceof HttpError) reportService(service, true);
}

/** Reads and validates one answer; see `fetchJson`, which also tells the status recorder how the call went. */
async function fetchValidated<T extends z.ZodType>(
  url: string,
  schema: T,
  endpoint: string,
  service: Service,
  timeoutMs: number,
  init: RequestInit,
  maxBytes?: number,
): Promise<z.infer<T>> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  const unreachable = (error: unknown): never => {
    if (init.signal?.aborted) throw error;
    const detail = networkCode(error);
    throw new UnreachableError(service, timeout.aborted, detail ? { detail } : {});
  };
  const idempotent = (init.method ?? 'GET').toUpperCase() === 'GET';
  let response: Response | undefined;
  for (let attempt = 0; !response; attempt++) {
    try {
      response = await fetch(url, { ...init, signal });
    } catch (error) {
      const brokenConnection = !signal.aborted && idempotent;
      if (!brokenConnection || attempt >= BROKEN_CONNECTION_RETRIES) unreachable(error);
    }
  }
  if (!response.ok) throw new HttpError(response.status, endpoint, service);
  // The time limit also covers the body: a node that sends its headers and then stalls ends here.
  const body: unknown = await (maxBytes === undefined
    ? response.json()
    : readCapped(response, maxBytes, service).then((text) => JSON.parse(text) as unknown)
  ).catch((error: unknown) => {
    if (error instanceof ResponseTooLargeError) throw error;
    if (signal.aborted) return unreachable(error);
    throw new NotJsonError(endpoint, service);
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw schemaError(endpoint, parsed.error);
  return parsed.data;
}

/**
 * Fetches JSON and validates it at the boundary. `endpoint` is a key-free label for errors.
 * `maxBytes` stops the read of a body larger than that and throws `ResponseTooLargeError`.
 */
export async function fetchJson<T extends z.ZodType>(
  url: string,
  schema: T,
  endpoint: string,
  service: Service,
  timeoutMs: number,
  init: RequestInit = {},
  maxBytes?: number,
): Promise<z.infer<T>> {
  try {
    const parsed = await fetchValidated(url, schema, endpoint, service, timeoutMs, init, maxBytes);
    noteCall(service);
    return parsed;
  } catch (error) {
    noteCall(service, error);
    throw error;
  }
}
