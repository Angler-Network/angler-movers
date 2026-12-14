import {
  type Config,
  moveCard,
  type Note,
  type WhoKnewNote,
  whoKnewCard,
} from '@angler-movers/core';
import type { Postable } from './channel.ts';

/** The characters a card post holds at most, visible text only: a chat reader gives a post two seconds. */
export const CARD_TEXT_LIMIT = 600;

export const isWhoKnew = (note: Postable): note is Postable & WhoKnewNote =>
  'summary' in note || 'news' in note;
export const isMove = (note: Postable): note is Postable & Note => 'move' in note;

/**
 * A note ready for a chat: its card, the finding first. A note with no card (an early-buyers note,
 * or a Who knew note with no trade) is posted as it was, with the full render.
 */
export function withCard(config: Config, note: Postable): Postable {
  if (note.card) return note;
  const card = isWhoKnew(note)
    ? whoKnewCard(note, {
        ratio: config.whoKnew.unusualRatio,
        minUsd: config.whoKnew.unusualMinUsd,
      })
    : isMove(note)
      ? moveCard(note, config.evidence)
      : undefined;
  return card ? { ...note, card } : note;
}
