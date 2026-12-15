import {
  ATTRIBUTION_TEXT,
  type Config,
  DEMO_POST_TEXT,
  withoutTrailingSlash,
} from '@angler-movers/core';
import { z } from 'zod';
import { type Channel, failure, fitting, noteUrlOf, type Postable, postJson } from './channel.ts';

/** Telegram sendMessage: text of 1 to 4096 characters, counted after entity parsing. */
export const TELEGRAM_MESSAGE_LIMIT = 4096;

const replyBody = z.object({ ok: z.boolean(), description: z.string().optional() });

/** What Telegram counts: the text without tags, with the entities of the HTML dialect decoded. */
function visibleText(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

export const html = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const link = (label: string, url: string) =>
  `<a href="${html(new URL(url).href).replace(/"/g, '&quot;')}">${html(label)}</a>`;

/**
 * The card as a message, in the order of the Discord embed: the finding in bold, the verdict, the
 * figures on one line, the sources and the link to the full note, the attribution, and the demo
 * marker last.
 */
export function cardText(config: Config, note: Postable, attribution: string): string | undefined {
  const { card } = note;
  if (!card) return undefined;
  const url = noteUrlOf(config, note);
  const links = [
    ...card.sources.map(({ name, url: href }) => link(name, href)),
    ...(url ? [link('Full note', url)] : []),
  ];
  return [
    `<b>${html(card.title)}</b>`,
    html(card.verdict),
    ...(card.fields.length > 0
      ? [card.fields.map(({ name, value }) => `${html(name)}: ${html(value)}`).join(' | ')]
      : []),
    ...(links.length > 0 ? [links.join(' · ')] : []),
    `${attribution}${note.demo ? ` ${html(DEMO_POST_TEXT)}` : ''}`,
  ].join('\n');
}

/** Posts the Telegram HTML render of a note with a plain `sendMessage` call. */
export function telegramChannel(config: Config): Channel | undefined {
  const { botToken, chatId, apiBaseUrl } = config.telegram;
  if (!botToken || !chatId) return undefined;
  const url = `${withoutTrailingSlash(apiBaseUrl)}/bot${botToken}/sendMessage`;
  const secrets = [url, botToken];

  return {
    name: 'telegram',
    async send(note) {
      let posted: ReturnType<typeof fitting>;
      try {
        const card = cardText(
          config,
          note,
          link(ATTRIBUTION_TEXT, config.attribution.coingeckoUrl),
        );
        posted = card
          ? { text: card }
          : fitting(config, note, 'telegram', 'telegram', TELEGRAM_MESSAGE_LIMIT, visibleText);
      } catch (error) {
        return failure(error, secrets);
      }
      return postJson(
        url,
        {
          chat_id: chatId,
          text: posted.text,
          parse_mode: 'HTML',
          link_preview_options: { is_disabled: true },
        },
        {
          timeoutMs: config.httpTimeoutMs,
          secrets,
          reason: (body) => replyBody.safeParse(body).data?.description,
          confirmed: (body) => replyBody.safeParse(body).data?.ok === true,
          ...(posted.short && { short: posted.short }),
        },
      );
    },
  };
}
