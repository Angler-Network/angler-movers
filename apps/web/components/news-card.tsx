import type { Evidence } from '@angler-movers/core';
import { ExternalLink, Newspaper } from 'lucide-react';
import { formatMoment, hostOf } from '@/src/format';

/** One news evidence item, in the layout of an Angler News card. */
export function NewsCard({ item }: { item: Evidence }) {
  const { url, publishedAt } = item.source;
  return (
    <article className="border-b border-app-hairline py-(--news-padding) last:border-b-0">
      <div className="flex min-w-0 items-center gap-2 text-[12px] text-app-muted">
        <Newspaper className="size-4 shrink-0 text-app-faint" aria-hidden />
        <span className="min-w-0 truncate font-medium text-app-ink">{hostOf(url)}</span>
        {publishedAt && (
          <time dateTime={publishedAt} className="ml-auto shrink-0 tabular-nums">
            {formatMoment(publishedAt)}
          </time>
        )}
      </div>
      <h3 className="mt-1.5 text-[15px] font-semibold leading-snug">
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-start gap-1.5 hover:underline"
        >
          {String(item.value)}
          <ExternalLink className="mt-1 size-3.5 shrink-0 text-app-faint" aria-hidden />
        </a>
      </h3>
    </article>
  );
}
