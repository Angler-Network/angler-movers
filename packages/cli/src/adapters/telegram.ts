import { type Config, renderNote } from '@angler-movers/core';
import { z } from 'zod';
import { assertFits, type Channel, failure, postJson } from './channel.ts';

/** Telegram sendMessage: text of 1 to 4096 characters. Counted on the HTML here, which is stricter. */
export const TELEGRAM_MESSAGE_LIMIT = 4096;

const errorBody = z.object({ description: z.string() });

/** Posts the Telegram HTML render of a note with a plain `sendMessage` call. */
export function telegramChannel(config: Config): Channel | undefined {
  const { botToken, chatId, apiBaseUrl } = config.telegram;
  if (!botToken || !chatId) return undefined;
  const url = `${apiBaseUrl.replace(/\/+$/, '')}/bot${botToken}/sendMessage`;
  const secrets = [url, botToken];

  return {
    name: 'telegram',
    async send(note) {
      let text: string;
      try {
        text = renderNote(note, 'telegram', { coingeckoUrl: config.attribution.coingeckoUrl });
        assertFits(text, TELEGRAM_MESSAGE_LIMIT, 'telegram');
      } catch (error) {
        return failure(error, secrets);
      }
      return postJson(
        url,
        {
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          link_preview_options: { is_disabled: true },
        },
        {
          timeoutMs: config.httpTimeoutMs,
          secrets,
          reason: (body) => errorBody.safeParse(body).data?.description,
        },
      );
    },
  };
}
