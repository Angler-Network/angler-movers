import type { Config } from '@angler-movers/core';
import { z } from 'zod';
import { type Channel, failure, fitting, postJson } from './channel.ts';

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

/** Posts the Telegram HTML render of a note with a plain `sendMessage` call. */
export function telegramChannel(config: Config): Channel | undefined {
  const { botToken, chatId, apiBaseUrl } = config.telegram;
  if (!botToken || !chatId) return undefined;
  const url = `${apiBaseUrl.replace(/\/+$/, '')}/bot${botToken}/sendMessage`;
  const secrets = [url, botToken];

  return {
    name: 'telegram',
    async send(note) {
      let posted: ReturnType<typeof fitting>;
      try {
        posted = fitting(config, note, 'telegram', 'telegram', TELEGRAM_MESSAGE_LIMIT, visibleText);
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
          ...(posted.short && { short: true as const }),
        },
      );
    },
  };
}
