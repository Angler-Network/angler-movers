import type { Note } from '../../data-model.ts';
import { placeholderIds } from '../../note/grounding.ts';
import { feedUnread } from '../silent/silent-hint.ts';
import { splitNewsLabels } from '../split/items.ts';
import { SPLIT_SECTION_TITLE } from '../split/section.ts';
import { inTokenContext, NAME_NEWS_PREFIX } from './name-news.ts';

/**
 * A stored note without the stories found by the token's name that do not speak of the token (a
 * campus or a planet that shares the name), as notes written before that rule have them. When the
 * note says the Angler feed could not be read, it makes no claim about the news, so it shows none
 * of the name stories either: notes written before that rule have them. Their
 * split figures go with them, and so does every sentence that cites one of them; the rest of the
 * note, each figure with its source, stays. A note whose own text would lose a sentence is left as
 * it was: the agent never rewrites what the model wrote.
 */
export function withoutOffTopicNames(note: Note, contextWords: readonly string[]): Note {
  const symbol = note.move.token.symbol;
  const unread = feedUnread(note.evidence);
  const offTopic = note.evidence.filter(
    (item) =>
      item.kind === 'news' &&
      item.label.startsWith(NAME_NEWS_PREFIX) &&
      (unread ||
        !inTokenContext({ title: String(item.value), summary: undefined }, symbol, contextWords)),
  );
  if (offTopic.length === 0) return note;
  const splitLabels = new Set(
    offTopic.flatMap((item) => Object.values(splitNewsLabels(String(item.value)))),
  );
  const dropped = new Set([
    ...offTopic.map((item) => item.id),
    ...note.evidence.filter((item) => splitLabels.has(item.label)).map((item) => item.id),
  ]);
  const cites = (sentence: { text: string; evidence: readonly string[] }) =>
    [...sentence.evidence, ...placeholderIds(sentence.text)].some((id) => dropped.has(id));
  if (
    note.draft.sentences.some(cites) ||
    placeholderIds(note.draft.headline).some((id) => dropped.has(id))
  ) {
    return note;
  }
  const news = new Set(note.evidence.filter((item) => item.kind === 'news').map((item) => item.id));
  const citesNews = (sentence: { evidence: readonly string[] }) =>
    sentence.evidence.some((id) => news.has(id));
  const sections = (note.sections ?? [])
    .map((section) => {
      const sentences = section.sentences.filter((s) => !cites(s));
      // A split section left with no story only says how the price went: it is about no news.
      const noStory =
        section.title === SPLIT_SECTION_TITLE &&
        section.sentences.some(citesNews) &&
        !sentences.some(citesNews);
      return { ...section, sentences: noStory ? [] : sentences };
    })
    .filter((section) => section.sentences.length > 0);
  return {
    ...note,
    evidence: note.evidence.filter((item) => !dropped.has(item.id)),
    ...(note.sections && { sections }),
  };
}
