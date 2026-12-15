import { z } from 'zod';

/** Env variables of the channels a note is posted to; `channel-urls.ts` checks the URLs where a note is posted. */
export const channelsEnvShape = {
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
  // Checked where a note is posted (channel-urls.ts): a typo here must not stop a command that posts nothing.
  TELEGRAM_API_BASE_URL: z.string().default('https://api.telegram.org'),
  DISCORD_WEBHOOK_URL: z.string().optional(),
};

type ChannelsEnv = z.infer<z.ZodObject<typeof channelsEnvShape>>;

export function buildChannelsConfig(env: ChannelsEnv) {
  return {
    telegram: {
      botToken: env.TELEGRAM_BOT_TOKEN,
      chatId: env.TELEGRAM_CHAT_ID,
      apiBaseUrl: env.TELEGRAM_API_BASE_URL,
    },
    discord: { webhookUrl: env.DISCORD_WEBHOOK_URL },
  } as const;
}
