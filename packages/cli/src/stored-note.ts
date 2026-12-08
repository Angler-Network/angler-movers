import { formatTime, type Note } from '@angler-movers/core';

/**
 * `explain` returns the stored note of the same token and window while it is younger than the
 * window. A note written before the call started is that stored note: say so, with its time.
 */
export function storedNoteLine(note: Note, startedAt: number): string | undefined {
  if (Date.parse(note.createdAt) >= startedAt) return undefined;
  return `Stored note ${note.id} from ${formatTime(note.createdAt)}. It is younger than the ${note.move.window} window, so it was not written again.`;
}
