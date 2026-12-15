import { z } from 'zod';
import { errorName } from '../../util/error-name.ts';
import {
  fetchJson,
  HttpError,
  ResponseTooLargeError,
  SchemaError,
  schemaError,
  UnreachableError,
} from '../../util/net/http.ts';
import { retryOnce } from '../angler/retry.ts';

export class RpcError extends Error {
  override name = 'RpcError';
  readonly code: number | undefined;
  constructor(message: string, code?: number) {
    super(message);
    this.code = code;
  }
}

/** The node refuses or throttles the method. A keyed `SOLANA_RPC_URL` is the fix. */
export class RpcUnavailableError extends RpcError {
  override name = 'RpcUnavailableError';
}

export type Rpc = <T extends z.ZodType>(
  method: string,
  params: unknown[],
  result: T,
) => Promise<z.infer<T>>;

const envelopeSchema = z.object({
  result: z.unknown().optional(),
  error: z.object({ code: z.number().int(), message: z.string() }).optional(),
});

const HTTP_TOO_MANY_REQUESTS = 429;
/** JSON-RPC: "limit exceeded", and "excluded from account secondary indexes". */
const UNAVAILABLE_CODES = new Set([-32005, -32010]);

function unavailable(method: string): RpcUnavailableError {
  return new RpcUnavailableError(
    `${method}: the RPC node refused or limited the call. Set a keyed SOLANA_RPC_URL.`,
  );
}

/**
 * JSON-RPC over `fetch`. The URL may hold a provider key, so errors name the method only and
 * a failed request is reported by its error name, never by the message a runtime may build from the URL.
 * `maxBytes` caps the size of an answer that is read (`ResponseTooLargeError`). A call the node
 * rate-limits or drops is sent once more after `retryDelayMs`; a public node limits bursts, and one
 * refused read must not mark the whole service as failing.
 */
export function createRpc(
  url: string,
  timeoutMs: number,
  maxBytes?: number,
  retryDelayMs = 0,
): Rpc {
  return async (method, params, resultSchema) => {
    const endpoint = `solana:${method}`;
    let response: z.infer<typeof envelopeSchema>;
    const call = () =>
      fetchJson(
        url,
        envelopeSchema,
        endpoint,
        'solana',
        timeoutMs,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        },
        maxBytes,
      );
    try {
      response = retryDelayMs > 0 ? await retryOnce(call, retryDelayMs) : await call();
    } catch (error) {
      if (
        error instanceof SchemaError ||
        error instanceof UnreachableError ||
        error instanceof ResponseTooLargeError
      ) {
        throw error;
      }
      if (error instanceof HttpError) {
        if (error.status === HTTP_TOO_MANY_REQUESTS) throw unavailable(method);
        throw new RpcError(`${method}: HTTP ${error.status}`);
      }
      throw new RpcError(`${method}: request failed (${errorName(error)})`);
    }
    if (response.error) {
      if (UNAVAILABLE_CODES.has(response.error.code)) throw unavailable(method);
      throw new RpcError(`${method}: ${response.error.message}`, response.error.code);
    }
    const parsed = resultSchema.safeParse(response.result);
    if (!parsed.success) throw schemaError(endpoint, parsed.error);
    return parsed.data;
  };
}
