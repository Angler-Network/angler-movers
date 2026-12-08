import type { Evidence } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { PROVIDER_NAMES } from '@/src/core';

/** The sources a sentence cites, one link per page, named after the provider. */
export function SourceLinks({
  ids,
  evidence,
}: {
  ids: readonly string[];
  evidence: readonly Evidence[];
}) {
  const byId = new Map(evidence.map((item) => [item.id, item]));
  const sources = new Map<string, Evidence['source']>();
  for (const id of ids) {
    const source = byId.get(id)?.source;
    if (source) sources.set(source.url, source);
  }
  return (
    <span className="ml-2 inline-flex flex-wrap items-center gap-1.5 align-middle">
      {Array.from(sources.values(), ({ provider, url }) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-full border border-app-hairline-strong px-2 py-0.5 text-[11px] text-app-muted hover:text-app-ink"
        >
          {PROVIDER_NAMES[provider]}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      ))}
    </span>
  );
}
