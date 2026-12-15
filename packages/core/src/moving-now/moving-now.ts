import type { Evidence, Move, Note } from '../data-model.ts';
import { type Cause, causeOf } from '../evidence/items/cause.ts';
import { moveSplitViews, type SplitView } from '../evidence/split/view.ts';
import { toPlainText } from '../note/index.ts';
import { evidenceById } from '../note/render/placeholders.ts';
import { MS_PER_SEC } from '../util/time.ts';
import { cardFigures, type MoveCard, type NewsState, newsState } from './card.ts';

/** One card of "Moving now": built from the detector's evidence, with the model's words when a note exists. */
export interface MovingNow {
  id: string;
  move: Move;
  /** The stored items the card shows; look them up in `evidence`. */
  change?: Evidence | undefined;
  volume?: Evidence | undefined;
  liquidity?: Evidence | undefined;
  /** The pool the figures are about, and its creation time when it is younger than the window. Absent in cards stored before they were kept. */
  pool?: Evidence | undefined;
  created?: Evidence | undefined;
  news: NewsState;
  cause: Cause;
  at: string;
  demo: boolean;
  /** How much of the move came before and after its first news item; absent with no split stored. */
  split?: SplitView;
  /** The note the model wrote for the move; absent while the summary is pending. */
  note?: { id: string; headline: string; paragraph?: string };
}

export interface MovingInput {
  notes: readonly Note[];
  cards: readonly MoveCard[];
  windowsSec: Record<Move['window'], number>;
  marketShare: number;
  now: number;
  /** The flat rule of a split; without it, no split. */
  flatPct?: number;
}

/** The split of the move around its first news item, when the evidence holds one. */
function splitOf(evidence: readonly Evidence[], { flatPct }: MovingInput) {
  const [split] = flatPct === undefined ? [] : moveSplitViews(evidence, flatPct);
  return split ? { split } : {};
}

const sameMove = (a: Move, b: Move) => a.token.mint === b.token.mint && a.window === b.window;

/** A move is "now" while its own window has not passed. Recorded demo data has no clock, so it stays. */
const isNow = (at: string, demo: boolean, move: Move, input: MovingInput) =>
  demo || input.now - Date.parse(at) < input.windowsSec[move.window] * MS_PER_SEC;

/**
 * The moves of the last windows, newest first: a note where the model wrote one, else the card the
 * detector kept. One entry for each token and window. No model is needed for any figure.
 */
export function movingNow(input: MovingInput): MovingNow[] {
  const fromNotes = input.notes
    .filter((note) => isNow(note.createdAt, note.demo, note.move, input))
    .map((note): MovingNow => {
      const byId = evidenceById(note.evidence);
      const [first] = note.draft.sentences;
      return {
        id: note.id,
        move: note.move,
        ...cardFigures(note.evidence),
        news: newsState(note.evidence),
        cause: causeOf(note.move, note.evidence, input),
        ...splitOf(note.evidence, input),
        at: note.createdAt,
        demo: note.demo,
        note: {
          id: note.id,
          headline: toPlainText(note.draft.headline, byId),
          // A pool that opened lately has its facts in the headline and in the age badge of its card.
          ...(first && !note.move.sinceOpen && { paragraph: toPlainText(first.text, byId) }),
        },
      };
    });
  const pending = input.cards
    .filter((card) => isNow(card.createdAt, card.demo, card.move, input))
    .filter(
      (card) =>
        !fromNotes.some((item) => sameMove(item.move, card.move) && item.at >= card.createdAt),
    )
    .map(
      (card): MovingNow => ({
        id: card.id,
        move: card.move,
        ...cardFigures(card.evidence),
        news: card.news,
        cause: card.cause,
        ...splitOf(card.evidence, input),
        at: card.createdAt,
        demo: card.demo,
      }),
    );
  return [...fromNotes, ...pending].sort((a, b) => b.at.localeCompare(a.at));
}
