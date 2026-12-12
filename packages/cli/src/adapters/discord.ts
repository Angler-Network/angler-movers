import { ATTRIBUTION_TEXT, type Config, DEMO_POST_TEXT, plainHeadline } from '@angler-movers/core';
import { z } from 'zod';
import {
  type Channel,
  failure,
  fitting,
  keptSentences,
  noteUrlOf,
  type Postable,
  postJson,
  renders,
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
  color?: number;
  fields?: { name: string; value: string; inline: boolean }[];
  footer?: { text: string };
};

/** The teal and the red of the web view, and a grey for a flow with nothing to say. */
const COLOR = { up: 0x26a69a, down: 0xef5350, neutral: 0x9aa6b6 } as const;

const FULL_NOTE_TEXT = 'Full note';

/**
 * The card as an embed: the finding is the title (a link to the full note when the web address is
 * set) and the description, three figures are inline fields, the sources and the CoinGecko
 * attribution are the footer. The demo marker comes last, so the finding is the first line.
 */
function cardEmbed(config: Config, note: Postable): Embed | undefined {
  const { card } = note;
  if (!card) return undefined;
  const url = noteUrlOf(config, note);
  const sources = card.sources.map(({ name, url: href }) => `[${name}](<${href}>)`).join(' · ');
  const description = [
    card.verdict,
    ...(sources ? [`Sources: ${sources}`] : []),
    ...(url ? [`[${FULL_NOTE_TEXT}](<${url}>)`] : []),
    ...(note.demo ? [DEMO_POST_TEXT] : []),
  ].join('\n\n');
  return {
    title: card.title,
    ...(url && { url }),
    description,
    color: COLOR[card.tone],
    fields: card.fields.map((field) => ({ ...field, inline: true })),
    footer: { text: ATTRIBUTION_TEXT },
  };
}

/**
 * The note as an embed: the headline is the title (a link to the full note when the web address is
 * set), the body with its source links is the description, the CoinGecko attribution is the footer.
 * The renders are tried fullest first (see `renders`); a short one is marked by `short`. Undefined
 * when none fits.
 */
function embedOf(config: Config, note: Postable): { embed: Embed; short?: ShortPost } | undefined {
  const title = plainHeadline(note);
  const footer = note.evidence.some((item) => item.source.provider === 'coingecko')
    ? ATTRIBUTION_TEXT
    : undefined;
  const url = noteUrlOf(config, note);
  const { coingeckoUrl } = config.attribution;
  for (const render of renders(config, note, 'discord', { headline: false })) {
    const description = render.text();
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
    return render.short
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
      const card = cardEmbed(config, note);
      if (card) {
        return postJson(
          webhookUrl,
          { embeds: [card], allowed_mentions: { parse: [] } },
          {
            timeoutMs: config.httpTimeoutMs,
            secrets,
            reason: (body) => errorBody.safeParse(body).data?.message,
          },
        );
      }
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
