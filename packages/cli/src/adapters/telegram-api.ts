import { type Config, errorName } from '@angler-movers/core';
import { z } from 'zod';
import { redact } from './channel.ts';

const envelope = z.object({
  ok: z.boolean(),
  description: z.string().optional(),
  result: z.unknown().optional(),
});

export type CallResult<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * One call to the Telegram Bot API as the alerts bot. The URL holds the token, so no message built
 * here carries it. `waitSec` is the server side of a long poll, added to the request timeout.
 */
export async function telegramCall<T>(
  config: Config,
  method: string,
  body: Record<string, unknown>,
  result: z.ZodType<T>,
  { signal, waitSec = 0 }: { signal?: AbortSignal; waitSec?: number } = {},
): Promise<CallResult<T>> {
  const { botToken } = config.alerts;
  if (!botToken) return { ok: false, error: 'TELEGRAM_ALERT_BOT_TOKEN is not set' };
  const url = `${config.telegram.apiBaseUrl.replace(/\/+$/, '')}/bot${botToken}/${method}`;
  const secrets = [url, botToken];
  const timeout = AbortSignal.timeout(config.httpTimeoutMs + waitSec * 1000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    const text = await response.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    const parsed = envelope.safeParse(json);
    if (!response.ok || !parsed.success || !parsed.data.ok) {
      const detail = parsed.success ? parsed.data.description : undefined;
      return {
        ok: false,
        error: redact(`HTTP ${response.status}${detail ? `: ${detail}` : ''}`, secrets),
      };
    }
    const value = result.safeParse(parsed.data.result);
    return value.success
      ? { ok: true, value: value.data }
      : { ok: false, error: 'the answer of Telegram does not match its schema' };
  } catch (error) {
    const code = error instanceof Error && error.cause instanceof Error ? error.cause.name : '';
    return { ok: false, error: redact(`request failed (${code || errorName(error)})`, secrets) };
  }
}

/** Sends a message in the HTML dialect, with no link preview. */
export function sendHtml(
  config: Config,
  chatId: string,
  text: string,
): Promise<CallResult<unknown>> {
  return telegramCall(
    config,
    'sendMessage',
    { chat_id: chatId, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } },
    z.unknown(),
  );
}

/** Sends plain text: a reply to a command, which may hold `<` and `&` from what the user typed. */
export function sendPlain(
  config: Config,
  chatId: string,
  text: string,
): Promise<CallResult<unknown>> {
  return telegramCall(
    config,
    'sendMessage',
    { chat_id: chatId, text, link_preview_options: { is_disabled: true } },
    z.unknown(),
  );
}
