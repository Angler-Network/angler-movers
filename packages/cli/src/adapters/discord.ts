import {
  ATTRIBUTION_TEXT,
  type Config,
  plainHeadline,
  renderBrief,
  renderNote,
} from '@angler-movers/core';
import { z } from 'zod';
import {
  type Channel,
  failure,
  fitting,
  keptSentences,
  noteUrlOf,
  type Postable,
  postJson,
  type ShortPost,
} from './channel.ts';

/** Discord webhook `content`: up to 2000 characters. */
export const DISCORD_CONTENT_LIMIT = 2000;

/** Discord embed: title 256, description 4096, and 6000 for title, description and footer together. */
export const DISCORD_EMBED_TITLE_LIMIT = 256;
export const DISCORD_EMBED_DESCRIPTION_LIMIT = 4096;
export const DISCORD_EMBED_TOTAL_LIMIT = 6000;

type Embed = {
  title: string;
  url?: string;
  description: string;
  footer?: { text: string };
};

/**
 * The note as an embed: the headline is the title (a link to the full note when the web address is
 * set), the body with its source links is the description, the CoinGecko attribution is the footer.
 * The full render is tried first, then the one with a link per source, then the short post (the
 * kept sentences and a pointer to the full note), which `short` marks. Undefined when none fits.
 */
function embedOf(config: Config, note: Postable): { embed: Embed; short?: ShortPost } | undefined {
  const title = plainHeadline(note);
  const footer = note.evidence.some((item) => item.source.provider === 'coingecko')
    ? ATTRIBUTION_TEXT
    : undefined;
  const url = noteUrlOf(config, note);
  const { coingeckoUrl } = config.attribution;
  const options = { coingeckoUrl, headline: false };
  const renders = [
    () => renderNote(note, 'discord', options),
    () => renderNote(note, 'discord', { ...options, compact: true }),
    () =>
      renderBrief(note, 'discord', {
        ...options,
        ...(note.brief && { keep: note.brief }),
        noteUrl: url,
      }),
  ];
  for (const render of renders) {
    const description = render();
    const total = title.length + description.length + (footer?.length ?? 0);
    if (
      title.length > DISCORD_EMBED_TITLE_LIMIT ||
      description.length > DISCORD_EMBED_DESCRIPTION_LIMIT ||
      total > DISCORD_EMBED_TOTAL_LIMIT
    ) {
      continue;
    }
    const embed = {
      title,
      ...(url && { url }),
      description,
      ...(footer && { footer: { text: footer } }),
    };
    return render === renders.at(-1)
      ? {
          embed,
          short: {
            link: url !== undefined,
            attribution: description.includes(coingeckoUrl),
            sentences: keptSentences(note),
          },
        }
      : { embed };
  }
  return undefined;
}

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
      let embedded: ReturnType<typeof embedOf>;
      let posted: ReturnType<typeof fitting> | undefined;
      try {
        embedded = embedOf(config, note);
        if (!embedded) posted = fitting(config, note, 'discord', 'discord', DISCORD_CONTENT_LIMIT);
      } catch (error) {
        return failure(error, secrets);
      }
      const short = embedded?.short ?? posted?.short;
      return postJson(
        webhookUrl,
        {
          ...(embedded ? { embeds: [embedded.embed] } : { content: posted?.text }),
          allowed_mentions: { parse: [] },
        },
        {
          timeoutMs: config.httpTimeoutMs,
          secrets,
          reason: (body) => errorBody.safeParse(body).data?.message,
          ...(short && { short }),
        },
      );
    },
  };
}
