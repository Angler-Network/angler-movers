import type { Note } from '../data-model.ts';
import { causeLabel, causeOf } from '../evidence/items/cause.ts';
import { formatValue } from '../note/format.ts';
import { citedSources } from '../note/render/cited.ts';
import { firstSentences, type PostCard, shownFigure } from '../note/render/move-post-card.ts';
import { evidenceById, toPlainText } from '../note/render/placeholders.ts';
import { cardFigures, POOL_LIQUIDITY_NAME, poolVolumeName } from './card.ts';

/** The post of a move note: the token, the change and its period, the cause label, then the first sentence of the note. */
export function moveCard(note: Note, rules: { marketShare: number }): PostCard {
  const byId = evidenceById(note.evidence);
  const { move } = note;
  const { change, volume, liquidity } = cardFigures(note.evidence);
  const cause = causeLabel(causeOf(move, note.evidence, rules));
  const [lead] = note.draft.sentences;
  const fields = [
    {
      name: 'Change',
      value: formatValue({ kind: 'price_change', value: move.changePct, unit: 'pct' }),
    },
    { name: poolVolumeName(move.window), value: shownFigure(byId, volume?.id) },
    { name: POOL_LIQUIDITY_NAME, value: shownFigure(byId, liquidity?.id) },
  ].flatMap(({ name, value }) => (value === undefined ? [] : [{ name, value }]));
  return {
    title: `${move.token.symbol} ${formatValue({ kind: 'price_change', value: move.changePct, unit: 'pct' })} in ${move.window}. ${cause}`,
    tone: move.changePct >= 0 ? 'up' : 'down',
    verdict: firstSentences(toPlainText(lead ? lead.text : note.draft.headline, byId), 1),
    fields,
    sources: citedSources(
      [change, volume, liquidity].flatMap((item) => (item ? [item.id] : [])),
      byId,
    ),
  };
}
