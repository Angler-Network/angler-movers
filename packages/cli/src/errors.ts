import { type Config, failureLine } from '@angler-movers/core';
import { redact } from './channels/channel.ts';

export function secretsOf(config: Config): string[] {
  return [
    config.coingecko.apiKey,
    config.angler.apiKey,
    config.llm.apiKey,
    config.telegram.botToken,
    config.alerts.botToken,
    config.discord.webhookUrl,
    config.noteCommit.secretKey,
  ].filter((value): value is string => Boolean(value));
}

/** The cause of a failure in words: one line, no stack, no secret, no error class. */
export function errorText(error: unknown, secrets: readonly string[]): string {
  const message =
    failureLine(error) ?? (error instanceof Error ? error.message : 'Unexpected error.');
  return redact(message.split('\n')[0] ?? '', secrets);
}

/** What the user sees when a command fails. */
export function errorLine(error: unknown, secrets: readonly string[]): string {
  return `movers: ${errorText(error, secrets)}`;
}
