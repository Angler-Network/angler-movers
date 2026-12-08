import { olderLine } from '@angler-movers/core';

/** A list followed by the count of stored notes an earlier build wrote, which no list shows. */
export function withOlder(text: string, olderCount: number): string {
  const line = olderLine(olderCount);
  return line ? `${text}\n\n${line}` : text;
}
