import { citedSources } from '../../note/render/cited.ts';
import { firstSentences, type PostCard, shownFigure } from '../../note/render/move-post-card.ts';
import { evidenceById, toPlainText } from '../../note/render/placeholders.ts';
import {
  VERDICT_TEXT,
  type VerdictLabel,
  type VerdictRules,
  verdictOf,
} from '../analysis/verdict.ts';
import type { WhoKnewNote } from '../note-schema.ts';

const TONE: Record<VerdictLabel, PostCard['tone']> = {
  'unusual-buying': 'up',
  'unusual-selling': 'down',
  'nothing-unusual': 'neutral',
  'not-enough-data': 'neutral',
};

const FIELDS = ['Bought', 'Sold', 'Price after'];
const SENTENCES = 2;

/** The post of a Who knew note, or undefined when no pool holds a trade: the old render says why. */
export function whoKnewCard(note: WhoKnewNote, rules: VerdictRules): PostCard | undefined {
  const verdict = verdictOf(note, rules);
  if (!verdict) return undefined;
  const byId = evidenceById(note.evidence);
  const tiles = FIELDS.flatMap((name) => {
    const tile = verdict.tiles.find((item) => item.label === name);
    const value = tile && shownFigure(byId, tile.id);
    return value === undefined ? [] : [{ name, value }];
  });
  return {
    title: `${note.token.symbol}: ${VERDICT_TEXT[verdict.label]}`,
    tone: TONE[verdict.label],
    verdict: firstSentences(toPlainText(verdict.text, byId), SENTENCES),
    fields: tiles,
    sources: citedSources(verdict.evidence, byId),
  };
}
