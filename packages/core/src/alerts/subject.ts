import type { Note } from '../data-model.ts';
import type { WhoKnewNote } from '../whoknew/note-schema.ts';
import { buyerWallets } from '../whoknew/repeat/buyer-wallets.ts';
import type { AlertSubject } from './match.ts';

/** The facts a list is matched against, read from a move note. */
export const moveSubject = (note: Pick<Note, 'move'>): AlertSubject => ({
  kind: 'move',
  mint: note.move.token.mint,
  symbol: note.move.token.symbol,
  changePct: note.move.changePct,
});

/** The same, read from a Who knew note. */
export const whoKnewSubject = (
  note: Pick<WhoKnewNote, 'token' | 'summary' | 'evidence'>,
): AlertSubject => ({
  kind: 'whoknew',
  mint: note.token.mint,
  symbol: note.token.symbol,
  buyers: buyerWallets(note),
});
