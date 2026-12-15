import type { Evidence, FollowUp, FollowUpOutcome, Source } from '../data-model.ts';
import type { NewsRequest } from '../sources/angler/index.ts';
import type { UnclearReason, Verdict } from './classify.ts';

/** The screen text of each outcome. It names what the feed shows, never a cause of the move. */
export const OUTCOME_TEXT: Record<FollowUpOutcome, string> = {
  entered_later: 'Published earlier, entered the feed later.',
  published_after: 'Published after the first look.',
  check_first_match: 'Check the first match.',
  no_match: 'No match in the one-hour check.',
  unclear: 'Result unclear.',
};

const UNCLEAR_TEXT: Record<UnclearReason, string> = {
  read_failed: 'the Angler feed could not be read for {window}.',
  no_link: 'an item about the token in {window} has no link a reader can open.',
  no_time: 'an item about the token in {window} has no time it entered the feed.',
  times_disagree:
    'an item about the token in {window} entered the feed before the time it was published.',
  page_full: 'the Angler API returned a full page for {window}, so the check may miss items.',
};

const ITEM_TEXT: Record<Exclude<FollowUpOutcome, 'unclear' | 'no_match'>, string> = {
  entered_later:
    '{headline} was published at {published}, before the first look, and entered the Angler feed at {ingested}, after it.',
  published_after:
    '{headline} was published at {published} and entered the Angler feed at {ingested}, both after the first look.',
  check_first_match:
    '{headline} was published at {published} and entered the Angler feed at {ingested}, both before the first look, but the first look did not match it.',
};

export const FOLLOW_UP_LABELS = {
  firstLook: 'End of the window the first look read in the Angler feed',
  window: 'Window of the one-hour check in the Angler feed',
  count: 'Angler items with the token as primary subject in that window',
  headline: 'Headline found in the one-hour check',
  published: 'Time the item was published',
  ingested: 'Time the item entered the Angler feed',
  importance: 'Angler importance score of the item',
} as const;

export type BuildInput = {
  noteId: string;
  verdict: Verdict;
  /** The note's own item for the window of the first look: its end is the first look. */
  firstLook: Evidence;
  firstLookAt: string;
  window: { from: string; to: string };
  request: NewsRequest;
  checkedAt: string;
  /** The first id after the note's own evidence, so the ids of both never clash on one page. */
  firstId: number;
};

type Sentence = FollowUp['sentences'][number];

/** A sentence from a template with `{key}` slots: it cites exactly the items it shows. */
function fill(text: string, slots: Record<string, Evidence>): Sentence {
  const used = Object.entries(slots).filter(([key]) => text.includes(`{${key}}`));
  return {
    text: used.reduce((out, [key, item]) => out.replaceAll(`{${key}}`, `{${item.id}}`), text),
    evidence: used.map(([, item]) => item.id),
  };
}

/** A sentence with no figure: it still cites the item it speaks about. */
const about = (text: string, cited: Evidence): Sentence => ({ text, evidence: [cited.id] });

/** The follow-up of one note, from the verdict: every time and count it states is one of its items. */
export function buildFollowUp(input: BuildInput): FollowUp {
  const { verdict, request, checkedAt } = input;
  let next = input.firstId;
  const item = (
    kind: Evidence['kind'],
    label: string,
    value: Evidence['value'],
    unit: Evidence['unit'],
    source: Source,
  ): Evidence => ({ id: `e${next++}`, kind, label, value, unit, source });

  const feedSource: Source = {
    provider: 'angler',
    url: request.pageUrl,
    endpoint: request.endpoint,
    fetchedAt: checkedAt,
  };
  const firstLook = item(
    'news_check',
    FOLLOW_UP_LABELS.firstLook,
    input.firstLookAt,
    'time',
    input.firstLook.source,
  );
  const window = item(
    'news_check',
    FOLLOW_UP_LABELS.window,
    `${input.window.from} to ${input.window.to}`,
    'period',
    feedSource,
  );
  const evidence = [firstLook, window];
  const sentences = [
    fill(
      'The first look read the Angler feed up to {firstLook}. The one-hour check read it for {window} and counts only items that had entered the feed by the end of that window.',
      { firstLook, window },
    ),
  ];

  if (verdict.outcome === 'unclear') {
    sentences.push(
      fill(`${OUTCOME_TEXT.unclear} The reason: ${UNCLEAR_TEXT[verdict.reason]}`, { window }),
    );
  } else {
    const count = item('news_check', FOLLOW_UP_LABELS.count, verdict.matched, 'count', feedSource);
    evidence.push(count);
    sentences.push(
      fill(
        `${OUTCOME_TEXT[verdict.outcome]} The Angler API returned {count} items that have this token as their primary subject in that window. A match on the ticker alone is not counted.`,
        { count },
      ),
    );
    if (verdict.outcome === 'no_match') {
      sentences.push(
        about('This says what the Angler feed holds; it does not say that no news exists.', count),
      );
    } else {
      const { item: news } = verdict;
      const article: Source = {
        provider: 'angler',
        url: news.url,
        endpoint: request.endpoint,
        fetchedAt: checkedAt,
        publishedAt: news.publishedAt,
        ...(news.originalTitle && { originalTitle: news.originalTitle }),
        ...(news.lang && { lang: news.lang }),
      };
      const headline = item('news', FOLLOW_UP_LABELS.headline, news.title, 'text', article);
      const published = item('news', FOLLOW_UP_LABELS.published, news.publishedAt, 'time', article);
      const ingested = item(
        'news',
        FOLLOW_UP_LABELS.ingested,
        news.ingestedAt ?? '',
        'time',
        feedSource,
      );
      const importance = item(
        'news',
        FOLLOW_UP_LABELS.importance,
        news.importanceScore,
        'count',
        feedSource,
      );
      evidence.push(headline, published, ingested, importance);
      sentences.push(
        fill(ITEM_TEXT[verdict.outcome], { headline, published, ingested }),
        fill('Angler gives the item an importance score of {importance}.', { importance }),
        about(
          'A news item close in time to a price move does not show that the news caused the move.',
          headline,
        ),
      );
    }
  }
  return { noteId: input.noteId, checkedAt, outcome: verdict.outcome, sentences, evidence };
}
