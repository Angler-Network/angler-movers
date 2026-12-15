import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { type Config, readSubscriptions, runCommand, writeSubscription } from '@angler-movers/core';
import { z } from 'zod';
import { sendPlain, telegramCall } from '../channels/telegram-api.ts';
import type { Log } from '../log.ts';

class BotNotSetUpError extends Error {
  override name = 'BotNotSetUpError';
}

const updatesSchema = z.array(
  z.object({
    update_id: z.number().int(),
    message: z
      .object({
        chat: z.object({ id: z.number().int(), type: z.string() }),
        text: z.string().optional(),
      })
      .optional(),
  }),
);
const meSchema = z.object({ username: z.string().optional() });

/** Answers one message: a private chat only, one command at a time, the list stored under the chat id. */
async function handle(config: Config, chatId: string, text: string, log: Log): Promise<void> {
  const path = join(config.dataDir, config.alerts.file);
  const store = await readSubscriptions(path);
  const result = runCommand(
    text,
    store.chats[chatId],
    Object.keys(store.chats).length,
    config.alerts,
    new Date(),
  );
  if (result.list !== undefined) await writeSubscription(path, chatId, result.list);
  const sent = await sendPlain(config, chatId, result.reply);
  if (!sent.ok) log.warn(`bot: reply to chat ${chatId} failed: ${sent.error}`);
}

/**
 * Reads the messages sent to the alerts bot by long poll and answers each command. Runs until
 * `signal` aborts. Run one instance only: two would answer every message twice.
 */
export async function bot(config: Config, log: Log, signal: AbortSignal): Promise<void> {
  if (!config.alerts.botToken) {
    throw new BotNotSetUpError('Set TELEGRAM_ALERT_BOT_TOKEN to run the alerts bot.');
  }
  const me = await telegramCall(config, 'getMe', {}, meSchema, { signal });
  if (!me.ok) throw new BotNotSetUpError(`Telegram refused the bot token (${me.error}).`);
  log.out(`bot: listening as @${me.value.username ?? 'the bot'}`);

  let offset = 0;
  while (!signal.aborted) {
    const polled = await telegramCall(
      config,
      'getUpdates',
      { offset, timeout: config.alerts.pollTimeoutSec, allowed_updates: ['message'] },
      updatesSchema,
      { signal, waitSec: config.alerts.pollTimeoutSec },
    );
    if (!polled.ok) {
      if (signal.aborted) return;
      log.warn(`bot: ${polled.error}; trying again in ${config.alerts.retrySec} s`);
      await sleep(config.alerts.retrySec * 1000, undefined, { signal }).catch(() => undefined);
      continue;
    }
    for (const update of polled.value) {
      offset = update.update_id + 1;
      const { message } = update;
      if (message?.chat.type !== 'private' || message.text === undefined) continue;
      try {
        await handle(config, String(message.chat.id), message.text, log);
      } catch (error) {
        log.warn(`bot: ${error instanceof Error ? error.message : 'a message failed'}`);
      }
    }
  }
}
