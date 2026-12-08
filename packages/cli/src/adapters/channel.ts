import type { Note } from '@angler-movers/core';

export type ChannelName = 'telegram' | 'discord';

/** A failed post is a value, not an exception: the watch loop reads it and goes on. */
export type SendResult = { ok: true } | { ok: false; error: string };

export type Channel = {
  readonly name: ChannelName;
  send: (note: Note) => Promise<SendResult>;
};

export class MessageTooLongError extends Error {
  override name = 'MessageTooLongError';
}

/** Refuses a message over the limit: cutting it would cut a figure or its link. */
export function assertFits(text: string, limit: number, channel: ChannelName): void {
  if (text.length > limit) {
    throw new MessageTooLongError(
      `Note is ${text.length} characters, over the ${channel} limit of ${limit}.`,
    );
  }
}

const REDACTED = '[redacted]';

/** Removes every secret from a text before it reaches a log or a result. */
export function redact(text: string, secrets: readonly string[]): string {
  return secrets.reduce((out, secret) => (secret ? out.replaceAll(secret, REDACTED) : out), text);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export type PostOptions = {
  timeoutMs: number;
  secrets: readonly string[];
  /** Reads the reason out of an error body; undefined when the body has none. */
  reason: (body: unknown) => string | undefined;
  /** Whether a 2xx body confirms the post. Default: any 2xx does. */
  confirmed?: (body: unknown) => boolean;
};

/** Posts JSON. The URL holds a secret, so no message built here may carry it. */
export async function postJson(
  url: string,
  body: unknown,
  { timeoutMs, secrets, reason, confirmed = () => true }: PostOptions,
): Promise<SendResult> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    // Reading the body to the end frees the socket for the next post of a long run.
    const parsed = parseJson(await response.text());
    if (response.ok && confirmed(parsed)) return { ok: true };
    const detail = reason(parsed);
    const suffix = detail ? `: ${detail}` : '';
    return { ok: false, error: redact(`HTTP ${response.status}${suffix}`, secrets) };
  } catch (error) {
    const code = error instanceof Error && error.cause instanceof Error ? error.cause.name : '';
    const name = error instanceof Error ? error.name : 'Error';
    return { ok: false, error: redact(`request failed (${code || name})`, secrets) };
  }
}

/** Turns any failure while rendering into a result, so a bad note never reaches the wire. */
export function failure(error: unknown, secrets: readonly string[]): SendResult {
  const message = error instanceof Error ? error.message : 'unknown error';
  return { ok: false, error: redact(message, secrets) };
}
