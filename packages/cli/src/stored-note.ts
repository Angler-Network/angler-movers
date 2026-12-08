import { formatTime, type Note } from '@angler-movers/core';

/**
 * `explain` returns the stored note of the same token and window while it is younger than the
 * window. A note written before the call started is that stored note: say so, with its time, and how
 * to write a new one when the caller can (a note written while a source failed stays otherwise).
 */
export function storedNoteLine(
  note: Note,
  startedAt: number,
  forceHint?: string,
): string | undefined {
  if (Date.parse(note.createdAt) >= startedAt) return undefined;
  const line = `Stored note ${note.id} from ${formatTime(note.createdAt)}. It is younger than the ${note.move.window} window, so it was not written again.`;
  return forceHint ? `${line} ${forceHint}` : line;
}
