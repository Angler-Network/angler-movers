import {
  APIConnectionError as AnthropicConnectionError,
  APIConnectionTimeoutError as AnthropicTimeoutError,
} from '@anthropic-ai/sdk';
import {
  APIConnectionError as OpenAiConnectionError,
  APIConnectionTimeoutError as OpenAiTimeoutError,
} from 'openai';

/** The reply of a streamed call stopped for longer than the timeout between two parts. */
export class LlmIdleError extends Error {
  override name = 'LlmIdleError';
  readonly idleMs: number;
  constructor(idleMs: number) {
    super(`no part of the reply for ${idleMs} ms`);
    this.idleMs = idleMs;
  }
}

/** The call never reached the model, or the connection broke: the kind of failure a retry can mend. */
export const isConnectionFailure = (error: unknown): boolean =>
  error instanceof OpenAiConnectionError ||
  error instanceof AnthropicConnectionError ||
  error instanceof LlmIdleError;

/** The SDK gave up waiting for the answer, or the stream sat idle. */
export const isTimeout = (error: unknown): boolean =>
  error instanceof OpenAiTimeoutError ||
  error instanceof AnthropicTimeoutError ||
  error instanceof LlmIdleError;

const MAX_CHARS = 120;
const MAX_DEPTH = 4;
const URL = /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi;

/**
 * What the network said under a connection error, for the log: the code and the message of the
 * deepest cause (for example "UND_ERR_SOCKET: other side closed"). A URL is cut out and a secret
 * blanked, so the line is safe to print. Undefined when the error carries nothing more.
 */
export function connectionCause(
  error: unknown,
  secrets: readonly (string | undefined)[],
): string | undefined {
  if (error instanceof LlmIdleError) return error.message;
  let current: unknown = error;
  let found: { code?: string; message?: string } | undefined;
  for (let depth = 0; depth < MAX_DEPTH && current && typeof current === 'object'; depth++) {
    const { cause, code, message } = current as {
      cause?: unknown;
      code?: unknown;
      message?: unknown;
    };
    // The deepest cause that says something wins: the SDK's own message is the outermost.
    if (depth > 0 && (typeof code === 'string' || (typeof message === 'string' && message))) {
      found = {
        ...(typeof code === 'string' && { code }),
        ...(typeof message === 'string' && message && { message }),
      };
    }
    current = cause;
  }
  if (!found?.code && !found?.message) return undefined;
  let text = [found.code, found.message].filter(Boolean).join(': ').replace(URL, '<url>');
  for (const secret of secrets) if (secret) text = text.split(secret).join('<hidden>');
  return text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}...` : text;
}
