import { type Config, renderNote } from '@angler-movers/core';
import { z } from 'zod';
import { assertFits, type Channel, failure, postJson } from './channel.ts';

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
      let content: string;
      try {
        content = renderNote(note, 'discord', { coingeckoUrl: config.attribution.coingeckoUrl });
        assertFits(content, DISCORD_CONTENT_LIMIT, 'discord');
      } catch (error) {
        return failure(error, secrets);
      }
      return postJson(
        webhookUrl,
        { content, allowed_mentions: { parse: [] } },
        {
          timeoutMs: config.httpTimeoutMs,
          secrets,
          reason: (body) => errorBody.safeParse(body).data?.message,
        },
      );
    },
  };
}
