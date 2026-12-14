import { type Config, ConfigError } from './config.ts';
import { secureUrl } from './env-schema.ts';

const channelUrl = secureUrl('https');

/**
 * The URL of each channel that is set up, checked where a note is posted: `loadConfig` does not
 * check them, so a typo in one does not stop a command that posts nothing. The message names the
 * variable and the reason, never the value (it holds a secret).
 */
export function assertChannelUrls({
  telegram,
  discord,
  alerts,
}: Pick<Config, 'telegram' | 'discord' | 'alerts'>): void {
  const urls = [
    ...((telegram.botToken && telegram.chatId) || alerts.botToken
      ? [['TELEGRAM_API_BASE_URL', telegram.apiBaseUrl] as const]
      : []),
    ...(discord.webhookUrl ? [['DISCORD_WEBHOOK_URL', discord.webhookUrl] as const] : []),
  ];
  const problems = urls.flatMap(([name, value]) => {
    const { error } = channelUrl.safeParse(value);
    return error ? [`${name}: ${error.issues[0]?.message ?? 'Invalid URL'}`] : [];
  });
  if (problems.length > 0) throw new ConfigError(`Invalid environment: ${problems.join('; ')}`);
}
