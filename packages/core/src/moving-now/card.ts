import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../config/config.ts';
import { type Evidence, evidenceSchema, type Move, moveSchema } from '../data-model.ts';
import { causeOf } from '../evidence/items/cause.ts';
import {
  LIQUIDITY_LABEL,
  POOL_CHOICE_LABEL,
  POOL_CREATED_LABEL,
  POOL_VOLUME_LABEL,
  PRICE_CHANGE_LABEL,
} from '../evidence/items/coingecko-items.ts';
import { noteChangeItem } from '../evidence/items/move-change.ts';
import { NAME_NEWS_PREFIX } from '../evidence/news/name-news.ts';
import { NEWS_HEADLINE_LABEL } from '../evidence/news/news-items.ts';
import { feedUnread } from '../evidence/silent/silent-hint.ts';
import { createJsonDir, type JsonDir } from '../store/index.ts';

/** `name`: only stories that name the token with no coin tag, which are weaker than a tagged one. */
export type NewsState = 'yes' | 'name' | 'no' | 'not-checked';

/** The news of a move, from the evidence it was collected with. */
export function newsState(evidence: readonly Evidence[]): NewsState {
  const news = evidence.filter((item) => item.kind === 'news');
  if (news.some((item) => item.label === NEWS_HEADLINE_LABEL)) return 'yes';
  if (news.some((item) => item.label.startsWith(NAME_NEWS_PREFIX))) return 'name';
  return feedUnread(evidence) ? 'not-checked' : 'no';
}

/** The figures a "Moving now" card shows, each as the stored item with its source. */
export function cardFigures(evidence: readonly Evidence[]) {
  const labelled = (kind: Evidence['kind'], label: string) =>
    evidence.find((item) => item.kind === kind && item.label === label);
  return {
    change: noteChangeItem(evidence) ?? labelled('price_change', PRICE_CHANGE_LABEL),
    volume: labelled('volume', POOL_VOLUME_LABEL),
    liquidity: labelled('liquidity', LIQUIDITY_LABEL),
    /** The pool the figures are about, and when it was created when it is younger than the window. */
    pool: labelled('pool', POOL_CHOICE_LABEL),
    created: labelled('pool', POOL_CREATED_LABEL),
  };
}

/** What a card, a share picture and a post call the two figures: the same words wherever they are shown. */
export const poolVolumeName = (window: Move['window']) => `Pool volume, ${window}`;
export const POOL_LIQUIDITY_NAME = 'Pool liquidity';

/**
 * A move the detector found and the agent collected the evidence for, kept before the model writes
 * its note. It holds only the items the card shows, so a page can show the move when the model is
 * down. It is replaced once a note of the token and the window is stored.
 */
const moveCardSchema = z.object({
  id: z.string(),
  move: moveSchema,
  evidence: z.array(evidenceSchema),
  news: z.enum(['yes', 'name', 'no', 'not-checked']),
  cause: z
    .enum(['with-the-market', 'with-the-category', 'news', 'new-pool', 'large-trades', 'unknown'])
    .default('unknown'),
  createdAt: z.iso.datetime(),
  format: z.number().int().default(0),
  demo: z.boolean(),
});
export type MoveCard = z.infer<typeof moveCardSchema>;

export const moveCardId = (move: Pick<Move, 'token' | 'window'>) =>
  `${move.token.mint}-${move.window}`;

export function moveCardOf(
  move: Move,
  evidence: readonly Evidence[],
  { at, demo, marketShare }: { at: string; demo: boolean; marketShare: number },
): MoveCard {
  const { change, volume, liquidity, pool, created } = cardFigures(evidence);
  return {
    id: moveCardId(move),
    move,
    evidence: [change, volume, liquidity, pool, created].filter((item) => item !== undefined),
    news: newsState(evidence),
    cause: causeOf(move, evidence, { marketShare }),
    createdAt: at,
    format: 0,
    demo,
  };
}

export type MoveCardStore = JsonDir<MoveCard>;

const SUBDIR = 'moving';

/** One JSON file per token and window in `<dataDir>/moving`. A newer card replaces an older one of the same move. */
export function createMoveCardStore(
  config: Pick<Config, 'dataDir'>,
  warn: (message: string) => void = console.warn,
): MoveCardStore {
  return createJsonDir(
    join(config.dataDir, SUBDIR),
    moveCardSchema,
    warn,
    {
      id: (card) => card.id,
      at: (card) => card.createdAt,
      current: () => true,
    },
    'moving cards',
  );
}
