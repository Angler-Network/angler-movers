import { formatTime } from '../../note/index.ts';
import type { WhoKnewNote } from '../note-schema.ts';

/** When the price after of a note was read again, as a line a view shows; empty for a note never read again. */
export const priceAfterUpdated = (note: Pick<WhoKnewNote, 'priceAfter'>): string =>
  note.priceAfter?.refreshedAt
    ? `Price after read again at ${formatTime(note.priceAfter.refreshedAt)}, once its horizon had passed.`
    : '';
