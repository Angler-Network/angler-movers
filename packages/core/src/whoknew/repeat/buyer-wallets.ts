import type { WhoKnewNote } from '../note-schema.ts';

/**
 * The wallets listed as largest buyers before the publication, in any pool of the note: the wallet
 * that received the token where the note read it, else the signer. A wallet that sold as much as it
 * bought is not a buyer here (the note lists it apart).
 */
export function buyerWallets(note: Pick<WhoKnewNote, 'summary' | 'evidence'>): string[] {
  const byId = new Map(note.evidence.map((item) => [item.id, item.value]));
  const wallets = (note.summary ?? []).flatMap((pool) =>
    pool.buyers.flatMap((buyer) => {
      const value = byId.get(buyer.receiver ?? '') ?? byId.get(buyer.wallet);
      return typeof value === 'string' ? [value] : [];
    }),
  );
  return [...new Set(wallets)];
}
