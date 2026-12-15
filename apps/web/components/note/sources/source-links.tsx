import type { Evidence } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { pillClass } from '@/components/ui/badge/badge.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { citedSources } from '@/src/core.ts';
import { hostOf } from '@/src/lib/format/format.ts';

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
        <ExternalAnchor
          key={url}
          href={url}
          aria-label={`${name}, ${hostOf(url)}, opens in a new tab`}
          className={`${pillClass('muted')} inline-flex min-h-6 items-center gap-1 hover:text-app-ink`}
        >
          {name}
          <ExternalLink className="size-3" aria-hidden />
        </ExternalAnchor>
      ))}
    </span>
  );
}
