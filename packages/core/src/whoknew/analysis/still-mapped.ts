import { subjectMatch } from '../../arrival/subject/subject.ts';
import type { SubjectField } from '../../arrival/subject/subject-match.ts';
import { MAPPING_RULES_FORMAT } from '../../store/format.ts';
import type { WhoKnewNote } from '../note-schema.ts';

/**
 * Whether the news of a note of an earlier format would still be linked to its token. The entity
 * rules (another asset is primary, the first primary coin of the title) need what a note does not
 * keep, so a note passes only from `MAPPING_RULES_FORMAT` on, written when they were in force. The
 * subject rule is run again on what a note keeps: the title, the coin tag, the name Angler gave the
 * coin and the quote that linked them (where the first sentence of the summary held the match, the
 * quote is the part of it that counts). A note with no tag, no coin name or no quote cannot be
 * checked and does not pass.
 */
export function stillMapped(
  note: Pick<WhoKnewNote, 'format' | 'news' | 'token' | 'why' | 'evidence'>,
  subjectFields: readonly SubjectField[],
): boolean {
  if (note.format < MAPPING_RULES_FORMAT) return false;
  if (subjectFields.length === 0) return true;
  const { why } = note;
  if (!why?.coin) return false;
  const stored = (id: string) => note.evidence.find((item) => item.id === id)?.value;
  const tag = stored(why.tag);
  const coin = stored(why.coin);
  const quote = stored(why.match);
  if (tag !== note.token.symbol || typeof coin !== 'string' || typeof quote !== 'string') {
    return false;
  }
  return (
    subjectMatch({ title: note.news.title, summary: quote }, tag, coin, subjectFields) !== undefined
  );
}
