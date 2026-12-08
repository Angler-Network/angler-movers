import type { EvidenceDraft } from '../evidence/draft.ts';
import type { Evidence } from '../model.ts';
import type { WhoKnewNote } from '../whoknew/model.ts';

/** One earlier appearance of a wallet among the largest buyers of one pool before a news item, as the stored note holds it. */
export interface EarlierBuy {
  noteId: string;
  newsId: number;
  symbol: string;
  /** The figure counts large trades only. */
  largeOnly: boolean;
  /** The trade data of the note held the whole window. */
  covered: boolean;
  /** Copies of the note's evidence items, with their own sources. */
  title: EvidenceDraft;
  published: EvidenceDraft;
  usd: EvidenceDraft;
  window: EvidenceDraft;
}

const draftOf = ({ id: _id, ...draft }: Evidence): EvidenceDraft => draft;

const NEWS_TITLE_LABEL = 'News headline';
const NEWS_PUBLISHED_LABEL = 'Time the news was published';

/**
 * What a stored Who knew note holds about one wallet: one entry per pool where the wallet is listed
 * among the largest buyers. Nothing is summed or recomputed; each figure is the note's own item.
 */
export function earlierBuys(note: WhoKnewNote, wallet: string): EarlierBuy[] {
  const byId = new Map(note.evidence.map((item) => [item.id, item]));
  const title = note.evidence.find(
    (item) => item.kind === 'news' && item.label === NEWS_TITLE_LABEL,
  );
  const published = note.evidence.find(
    (item) => item.kind === 'news' && item.label === NEWS_PUBLISHED_LABEL,
  );
  if (!title || !published) return [];
  return (note.summary ?? []).flatMap((pool) =>
    pool.buyers.flatMap((buyer) => {
      const usd = byId.get(buyer.usd);
      const window = pool.window ? byId.get(pool.window) : undefined;
      const named = byId.get(buyer.receiver ?? buyer.wallet);
      if (named?.value !== wallet || !usd || !window) return [];
      return [
        {
          noteId: note.id,
          newsId: note.news.id,
          symbol: note.token.symbol,
          largeOnly: pool.series === 'large',
          covered: (pool.covered ? byId.get(pool.covered)?.value : undefined) === 'yes',
          title: draftOf(title),
          published: draftOf(published),
          usd: draftOf(usd),
          window: draftOf(window),
        },
      ];
    }),
  );
}
