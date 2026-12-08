import type { Note } from '@angler-movers/core';
import { ATTRIBUTION_TEXT, showsCoingecko } from '@/src/core';

/** Shown when a figure or a cited source on the page comes from Coingecko. */
export function CoingeckoAttribution({
  notes,
  url,
  always = false,
}: {
  notes: readonly Pick<Note, 'draft' | 'evidence'>[];
  url: string;
  /** The page names Coingecko data even when no note on it cites any. */
  always?: boolean;
}) {
  if (!always && !notes.some(showsCoingecko)) return null;
  return (
    <p className="mt-8 text-center text-[12px] text-app-muted">
      <a href={url} target="_blank" rel="noopener noreferrer" className="underline">
        {ATTRIBUTION_TEXT}
      </a>
    </p>
  );
}
