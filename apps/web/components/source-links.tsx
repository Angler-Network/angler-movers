import type { Evidence } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { citedSources } from '@/src/core';
import { hostOf } from '@/src/format';

/** The sources a sentence cites, one link per page, named after the provider. */
export function SourceLinks({
  ids,
  byId,
}: {
  ids: readonly string[];
  byId: ReadonlyMap<string, Evidence>;
}) {
  return (
    <span className="ml-2 inline-flex flex-wrap items-center gap-1.5 align-middle">
      {citedSources(ids, byId).map(({ name, url }) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${name}, ${hostOf(url)}, opens in a new tab`}
          className="inline-flex min-h-6 items-center gap-1 rounded-full border border-app-hairline-strong px-2 text-[11px] text-app-muted hover:text-app-ink"
        >
          {name}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      ))}
    </span>
  );
}
