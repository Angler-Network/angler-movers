import { join } from 'node:path';
import {
  type AlertReason,
  ATTRIBUTION_TEXT,
  type Config,
  matchAlert,
  moveSubject,
  readSubscriptions,
  reasonText,
  whoKnewSubject,
} from '@angler-movers/core';
import { isMove, isWhoKnew, withCard } from './card.ts';
import type { Postable } from './channel.ts';
import { cardText, html, link } from './telegram.ts';
import { sendHtml } from './telegram-api.ts';

/** The facts of a note that a list is matched against; undefined for a note no list can match (the early-buyers notes). */
function subjectOf(note: Postable) {
  if (isMove(note)) return moveSubject(note);
  if (isWhoKnew(note)) return whoKnewSubject(note);
  return undefined;
}

/** The alert: why the chat got it, then the short post of the note with its link. */
export function alertText(
  config: Config,
  note: Postable,
  reasons: readonly AlertReason[],
): string | undefined {
  const card = cardText(
    config,
    withCard(config, note),
    link(ATTRIBUTION_TEXT, config.attribution.coingeckoUrl),
  );
  if (!card) return undefined;
  return `<i>${html(`Why you got this: ${reasons.map(reasonText).join('; ')}.`)}</i>\n${card}`;
}

/**
 * Sends a finished note to every chat whose list it matches, as a short post with the link to the
 * full note. A chat that cannot be reached is a warning, never a failure of the watcher. A bot that
 * is not set up sends nothing.
 */
export async function deliverAlerts(
  config: Config,
  note: Postable,
  warn: (text: string) => void,
): Promise<void> {
  if (!config.alerts.botToken) return;
  const subject = subjectOf(note);
  if (!subject) return;
  let chats: Awaited<ReturnType<typeof readSubscriptions>>['chats'];
  try {
    chats = (await readSubscriptions(join(config.dataDir, config.alerts.file))).chats;
  } catch (error) {
    warn(`alerts: ${error instanceof Error ? error.message : 'cannot read the subscriptions'}`);
    return;
  }
  for (const [chatId, list] of Object.entries(chats)) {
    const reasons = matchAlert(list, subject);
    if (!reasons) continue;
    const text = alertText(config, note, reasons);
    if (!text) continue;
    const result = await sendHtml(config, chatId, text);
    if (!result.ok) warn(`alerts: chat ${chatId} failed: ${result.error}`);
  }
}
