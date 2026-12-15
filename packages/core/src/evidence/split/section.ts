import type { Evidence, NoteSection } from '../../data-model.ts';
import { readSplits } from './items.ts';

export const SPLIT_SECTION_TITLE = 'Before and after the news';

/** A share is stored in percent: past the whole move is over this. */
const WHOLE_PCT = 100;

/**
 * The section the agent writes itself from the split items: the move from its start to its end,
 * then for each news item the share of the move before and after it was published, with the price
 * then. Every figure is a placeholder of a stored item. None when the note stores no split.
 */
export function splitSection(evidence: readonly Evidence[]): NoteSection | undefined {
  const { news, flat, candles } = readSplits(evidence);
  // The candles are named by their item: the text holds no digit of its own.
  const by = candles ? `, read from {${candles.id}}` : '';
  if (flat) {
    return {
      title: SPLIT_SECTION_TITLE,
      sentences: [
        {
          text: `The top pool price changed {${flat.change.id}} over the move window${by}, less than {${flat.rule.id}}: too small to split around the news.`,
          evidence: [flat.change.id, flat.rule.id, ...(candles ? [candles.id] : [])],
        },
      ],
    };
  }
  const [first] = news;
  if (!first) return undefined;
  const { start, startAt, end, endAt, change } = first;
  const overshoot = news.some(
    ({ before }) => Number(before.value) > WHOLE_PCT || Number(before.value) < 0,
  );
  return {
    title: SPLIT_SECTION_TITLE,
    sentences: [
      {
        text: `The top pool price went from {${start.id}} at {${startAt.id}} to {${end.id}} at {${endAt.id}}, {${change.id}}${by}.`,
        evidence: [
          start.id,
          startAt.id,
          end.id,
          endAt.id,
          change.id,
          ...(candles ? [candles.id] : []),
        ],
      },
      ...news.map((split) => ({
        text: `"{${split.headline.id}}", published {${split.publishedAt.id}}: {${split.before.id}} of the move came before it and {${split.after.id}} after it. The price was {${split.price.id}} at {${split.priceAt.id}}.`,
        evidence: [
          split.headline.id,
          split.publishedAt.id,
          split.before.id,
          split.after.id,
          split.price.id,
          split.priceAt.id,
        ],
      })),
      ...(overshoot
        ? [
            {
              // No digit in the text: a share past the whole move is said in words.
              text: 'A share larger than the whole move means the price had gone past its end before the news and turned back after it; a share below none means it first went the other way.',
              evidence: [end.id],
            },
          ]
        : []),
    ],
  };
}
