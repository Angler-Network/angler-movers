import { formatValue } from '../note/index.ts';
import { MIN_BUY_LABEL } from '../prenews/evidence.ts';
import { hasFlow, type WhoKnewNote } from './model.ts';

type Listed = Pick<WhoKnewNote, 'summary' | 'evidence'>;

/** The wallets listed as buyers before publication, each counted once: the same wallet can lead the pools of two series. */
export function listedBuyers(note: Listed): number {
  const wallets = new Set<string>();
  for (const pool of note.summary ?? []) {
    for (const { wallet } of pool.buyers) {
      const address = note.evidence.find((item) => item.id === wallet)?.value;
      if (address !== undefined) wallets.add(String(address));
    }
  }
  return wallets.size;
}

/**
 * What a list card says of the buyers before publication: their number, or the smallest total that
 * a wallet needed to be listed. Undefined for a note that holds no trade (its card says why) and
 * for a note stored before the summary existed.
 */
export function buyersLine(note: Listed): string | undefined {
  if (!note.summary || !hasFlow(note)) return undefined;
  const count = listedBuyers(note);
  if (count > 0) return `${count} ${count === 1 ? 'buyer' : 'buyers'} before publication`;
  const min = note.evidence.find((item) => item.label.startsWith(MIN_BUY_LABEL));
  return min ? `No buyer above ${formatValue(min)}` : 'No listed buyer';
}

/** The note a first screen shows: the newest that lists a buyer, else the newest. `notes` is newest first. */
export const leadNote = <T extends Listed>(notes: readonly T[]): T | undefined =>
  notes.find((note) => listedBuyers(note) > 0) ?? notes[0];
