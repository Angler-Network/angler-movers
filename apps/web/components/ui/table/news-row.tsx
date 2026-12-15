import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';

const EDGE = {
  breaking: 'bg-[#ef5350]',
  important: 'bg-[#f5a524]',
  none: 'bg-transparent',
} as const;

/**
 * One row of a news list, in the anatomy of the Angler feeds: a 3 px edge in the weight of the item, an icon, a
 * meta line (tags, source, time, a boxed figure at the end), the headline, a summary and a row of chips.
 */
export function NewsRow({
  icon,
  meta,
  end,
  headline,
  href,
  external = false,
  summary,
  chips,
  edge = 'none',
}: {
  icon: ReactNode;
  meta: ReactNode;
  end?: ReactNode;
  headline: ReactNode;
  href?: string | undefined;
  external?: boolean;
  summary?: ReactNode;
  chips?: ReactNode;
  edge?: keyof typeof EDGE;
}) {
  return (
    <article className="group relative flex gap-3 border-b border-app-hairline px-3 py-(--news-padding) transition-colors last:border-b-0 hover:bg-app-chip/25">
      <span aria-hidden className={`absolute inset-y-2 left-0 w-[3px] rounded-r ${EDGE[edge]}`} />
      {icon}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-app-muted">
          {meta}
          {end && <span className="ml-auto inline-flex shrink-0 items-center gap-1.5">{end}</span>}
        </div>
        <h3 className="mt-1 text-[14px] font-semibold leading-snug text-app-ink">
          {href ? (
            <a
              href={href}
              {...(external && { target: '_blank', rel: 'noopener noreferrer' })}
              className="decoration-app-faint underline-offset-2 hover:underline"
            >
              {headline}
              {external && (
                <ExternalLink
                  className="ml-1 inline size-3 align-baseline text-app-faint opacity-0 transition-opacity group-hover:opacity-100"
                  aria-hidden
                />
              )}
            </a>
          ) : (
            headline
          )}
        </h3>
        {summary && <div className="mt-1 text-[12px] leading-snug text-app-muted">{summary}</div>}
        {chips && <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">{chips}</div>}
      </div>
    </article>
  );
}

/** The source of a row as a 32 px tile with its first letter, when the row has no token icon. */
export function SourceTile({ source }: { source: string }) {
  return (
    <span
      aria-hidden
      className="inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-app-hairline-strong bg-app-chip text-[13px] font-semibold uppercase text-app-muted"
    >
      {source.charAt(0) || '•'}
    </span>
  );
}
