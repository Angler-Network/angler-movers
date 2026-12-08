import type { Config } from '@angler-movers/core';
import { z } from 'zod';
import { type Channel, failure, fitting, postJson } from './channel.ts';

/** Discord webhook `content`: up to 2000 characters. */
export const DISCORD_CONTENT_LIMIT = 2000;

const errorBody = z.object({ message: z.string() });

/** Posts the Discord render of a note to a webhook. */
export function discordChannel(config: Config): Channel | undefined {
  const { webhookUrl } = config.discord;
  if (!webhookUrl) return undefined;
  // The token is the last path segment; Discord may echo it alone in an error body.
  const token = new URL(webhookUrl).pathname.split('/').filter(Boolean).at(-1) ?? '';
  const secrets = [webhookUrl, token];

  return {
    name: 'discord',
    async send(note) {
      let posted: ReturnType<typeof fitting>;
      try {
        posted = fitting(config, note, 'discord', 'discord', DISCORD_CONTENT_LIMIT);
      } catch (error) {
        return failure(error, secrets);
      }
      return postJson(
        webhookUrl,
        { content: posted.text, allowed_mentions: { parse: [] } },
        {
          timeoutMs: config.httpTimeoutMs,
          secrets,
          reason: (body) => errorBody.safeParse(body).data?.message,
          ...(posted.short && { short: true as const }),
        },
      );
    },
  };
}
