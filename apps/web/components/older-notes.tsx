import { olderLine } from '@/src/core';

/** Under a list: how many stored notes an earlier build wrote. They stay on disk and are not shown. */
export function OlderNotes({ count }: { count: number }) {
  const line = olderLine(count);
  if (!line) return null;
  return <p className="mt-4 text-small text-app-muted">{line}</p>;
}
