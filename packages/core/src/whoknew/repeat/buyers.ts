import { formatCount, formatValue, plural } from '../../note/index.ts';
import { MIN_BUY_LABEL } from '../../trades-before-news/analysis/evidence.ts';
import { hasFlow, type WhoKnewNote } from '../note-schema.ts';

type Listed = Pick<WhoKnewNote, 'summary' | 'evidence'>;

/** The wallets listed as buyers before publication, each counted once: the same wallet can lead the pools of two series, and two signers can credit one receiver. */
export function listedBuyers(note: Listed): number {
  const wallets = new Set<string>();
  for (const pool of note.summary ?? []) {
    for (const { wallet, receiver } of pool.buyers) {
      // The wallet that received the token is the buyer; the signer only where it was not read.
      const holder = receiver ?? wallet;
      const address = note.evidence.find((item) => item.id === holder)?.value;
      if (address !== undefined) wallets.add(String(address));
    }
  }
  return wallets.size;
}

/** "5 buyers listed": the note lists the largest buyers only, so a count of them is never the pool's number of buyers. */
const listed = (count: number) => `${formatCount(count)} ${plural(count, 'buyer')} listed`;

/**
 * What a list card says of the buyers before publication: the number listed, or the smallest total
 * that a wallet needed to be listed. Undefined for a note that holds no trade (its card says why) and
 * for a note stored before the summary existed.
 */
export function buyersLine(note: Listed): string | undefined {
  if (!note.summary || !hasFlow(note)) return undefined;
  const count = listedBuyers(note);
  if (count > 0) return `${listed(count)} before publication`;
  const min = note.evidence.find((item) => item.label.startsWith(MIN_BUY_LABEL));
  return min ? `No buyer above ${formatValue(min)}` : 'No listed buyer';
}

/** The line over the buyers table of a note: how many it lists for the lead pool and for the others. */
export function poolBuyersLine(inLead: number, inOthers: number): string {
  const others =
    inOthers > 0 ? `, ${listed(inOthers)} in other pools (see "Other pools" below)` : '';
  return `${listed(inLead)} for this pool${others}.`;
}

/** The note a first screen shows: the newest that lists a buyer, else the newest. `notes` is newest first. */
export const leadNote = <T extends Listed>(notes: readonly T[]): T | undefined =>
  notes.find((note) => listedBuyers(note) > 0) ?? notes[0];
