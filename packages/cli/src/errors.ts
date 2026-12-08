import { type Config, failureLine } from '@angler-movers/core';
import { redact } from './adapters/channel.ts';

export function secretsOf(config: Config): string[] {
  return [
    config.coingecko.apiKey,
    config.angler.apiKey,
    config.llm.apiKey,
    config.telegram.botToken,
    config.discord.webhookUrl,
  ].filter((value): value is string => Boolean(value));
}

/** One line, no stack, no secret: what the user sees when a command fails. */
export function errorLine(error: unknown, secrets: readonly string[]): string {
  const message =
    failureLine(error) ?? (error instanceof Error ? error.message : 'Unexpected error.');
  const firstLine = message.split('\n')[0] ?? '';
  return `movers: ${redact(firstLine, secrets)}`;
}
