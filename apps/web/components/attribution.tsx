import type { Note } from '@angler-movers/core';
import { AttributionLine } from '@/components/attribution-line';
import { ATTRIBUTION_TEXT, showsCoingecko } from '@/src/core';

/** Shown when a figure or a cited source on the page comes from Coingecko. */
export function CoingeckoAttribution({
  notes = [],
  url,
  always = false,
  className = 'mt-8 text-center',
}: {
  notes?: readonly Pick<Note, 'draft' | 'evidence'>[];
  url: string;
  /** The page names Coingecko data even when no note on it cites any. */
  always?: boolean;
  /** The place of the line on the page. */
  className?: string;
}) {
  if (!always && !notes.some(showsCoingecko)) return null;
  return <AttributionLine text={ATTRIBUTION_TEXT} url={url} className={className} />;
}
