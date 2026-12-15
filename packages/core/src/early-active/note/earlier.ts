import type { Evidence } from '../../data-model.ts';
import type { EvidenceDraft } from '../../evidence/collect/draft.ts';
import type { WhoKnewNote } from '../../whoknew/note-schema.ts';

/** One earlier appearance of a wallet among the largest buyers of one pool before a news item, as the stored note holds it. */
export interface EarlierBuy {
  noteId: string;
  newsId: number;
  symbol: string;
  /** The figure counts large trades only. */
  largeOnly: boolean;
  /** The wallet received the token in a transaction that another wallet signed: `usd` is that transaction only, not the signer's total. */
  credited: boolean;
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
 * among the largest buyers with at least `minBuyUsd` bought. Nothing is summed or recomputed; each
 * figure is the note's own item: the signer's window total, or, for a wallet that received the token
 * in a transaction another wallet signed, the amount of that transaction.
 */
export function earlierBuys(note: WhoKnewNote, wallet: string, minBuyUsd: number): EarlierBuy[] {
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
      const named = byId.get(buyer.receiver ?? buyer.wallet);
      const credited = named !== undefined && named.value !== byId.get(buyer.wallet)?.value;
      const usd = byId.get((credited ? buyer.txUsd : buyer.usd) ?? '');
      const window = pool.window ? byId.get(pool.window) : undefined;
      if (named?.value !== wallet || !usd || !window) return [];
      if (typeof usd.value !== 'number' || usd.value < minBuyUsd) return [];
      return [
        {
          noteId: note.id,
          newsId: note.news.id,
          symbol: note.token.symbol,
          largeOnly: pool.series === 'large',
          credited,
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
