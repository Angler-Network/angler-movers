import { z } from 'zod';

/** Env variables of the personal Telegram alerts: one bot that a user messages to set a list. */
export const alertsEnvShape = {
  // The token of the bot made with @BotFather. The `movers bot` command and both watchers read it.
  TELEGRAM_ALERT_BOT_TOKEN: z.string().optional(),
  // The bot's public name, for the link on the alerts page. Not a secret.
  TELEGRAM_ALERT_BOT_USERNAME: z.string().optional(),
  // One chat keeps at most this many watched tokens and followed wallets.
  ALERTS_MAX_TOKENS: z.coerce.number().int().min(1).max(200).default(20),
  ALERTS_MAX_WALLETS: z.coerce.number().int().min(1).max(200).default(20),
  // The bot refuses a new list past this many chats.
  ALERTS_MAX_CHATS: z.coerce.number().int().min(1).max(100_000).default(1_000),
  // How long one long poll to Telegram waits for a message, and how long the bot waits after a failed one.
  ALERTS_POLL_TIMEOUT_SEC: z.coerce.number().int().min(1).max(50).default(30),
  ALERTS_RETRY_SEC: z.coerce.number().int().min(1).max(600).default(5),
};

type AlertsEnv = z.infer<z.ZodObject<typeof alertsEnvShape>>;

export function buildAlertsConfig(env: AlertsEnv) {
  return {
    botToken: env.TELEGRAM_ALERT_BOT_TOKEN || undefined,
    username: env.TELEGRAM_ALERT_BOT_USERNAME?.replace(/^@/, '') || undefined,
    maxTokens: env.ALERTS_MAX_TOKENS,
    maxWallets: env.ALERTS_MAX_WALLETS,
    maxChats: env.ALERTS_MAX_CHATS,
    pollTimeoutSec: env.ALERTS_POLL_TIMEOUT_SEC,
    retrySec: env.ALERTS_RETRY_SEC,
    file: 'telegram-subscriptions.json',
  } as const;
}
