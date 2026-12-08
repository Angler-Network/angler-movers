import { type Config, type Note, renderBrief, renderNote } from '@angler-movers/core';
import { z } from 'zod';
import { assertFits, type Channel, failure, postJson } from './channel.ts';

/** Discord webhook `content`: up to 2000 characters. */
export const DISCORD_CONTENT_LIMIT = 2000;

const errorBody = z.object({ message: z.string() });

/**
 * The longest render that fits. The full note has a link on every figure. A note with a section can
 * pass the limit, so the second try keeps one link per source page of a sentence, and the third is
 * the headline with a link to the full note. A note that fits in none of them is refused.
 */
function fitting(config: Config, note: Note): string {
  const options = { coingeckoUrl: config.attribution.coingeckoUrl };
  const renders = [
    () => renderNote(note, 'discord', options),
    () => renderNote(note, 'discord', { ...options, compact: true }),
    () =>
      renderBrief(note, 'discord', {
        ...options,
        noteUrl: config.noteBaseUrl && `${config.noteBaseUrl.replace(/\/+$/, '')}/notes/${note.id}`,
      }),
  ];
  let last = '';
  for (const render of renders) {
    last = render();
    if (last.length <= DISCORD_CONTENT_LIMIT) return last;
  }
  assertFits(last, DISCORD_CONTENT_LIMIT, 'discord');
  return last;
}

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
        content = fitting(config, note);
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
