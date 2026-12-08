import type { Evidence } from '@angler-movers/core';
import { ATTRIBUTION_TEXT } from '@/src/core';

/** Shown when a figure on the page comes from Coingecko. */
export function CoingeckoAttribution({
  evidence,
  url,
}: {
  evidence: readonly Evidence[];
  url: string;
}) {
  if (!evidence.some((item) => item.source.provider === 'coingecko')) return null;
  return (
    <p className="mt-8 text-center text-[12px] text-app-muted">
      <a href={url} target="_blank" rel="noopener noreferrer" className="underline">
        {ATTRIBUTION_TEXT}
      </a>
    </p>
  );
}
