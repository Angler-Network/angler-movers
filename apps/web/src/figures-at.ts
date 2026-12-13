import type { Note } from '@angler-movers/core';

/**
 * When the figures of a move note were read: the read of its price, else the note's own time. A
 * price of a fast token is stale minutes later, so the note page says the time next to the text.
 */
export function figuresAt(note: Pick<Note, 'evidence' | 'createdAt'>): string {
  return note.evidence.find((item) => item.kind === 'price')?.source.fetchedAt ?? note.createdAt;
}
