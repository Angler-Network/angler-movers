import { ExternalLink, Newspaper } from 'lucide-react';
import { NewsHeadline, OriginalTitle } from '@/components/note/sources/news-title.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { formatTime, newsTitles } from '@/src/core.ts';
import { hostOf } from '@/src/lib/format/format.ts';

type News = {
  url: string;
  title: string;
  /** The post's own title, when `title` is Angler's English translation of it. */
  originalTitle?: string | undefined;
  /** The language code of the post. */
  lang?: string | undefined;
  publishedAt?: string | undefined;
  /** Set for a story that is not tagged with the coin: says how it relates to the token. */
  tag?: string | undefined;
};

/** One news item, in the layout of an Angler News card. */
export function NewsCard({ url, title, originalTitle, lang, publishedAt, tag }: News) {
  const titles = newsTitles({ title, originalTitle, lang });
  return (
    <article className="border-b border-app-hairline py-(--news-padding) last:border-b-0">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-label text-app-muted">
        <Newspaper className="size-4 shrink-0 text-app-faint" aria-hidden />
        <span className="max-w-full min-w-0 truncate font-medium text-app-ink">{hostOf(url)}</span>
        {publishedAt && (
          <time dateTime={publishedAt} className="ml-auto shrink-0 tabular-nums">
            Published {formatTime(publishedAt)}
          </time>
        )}
      </div>
      <h3 className="mt-1.5 text-title font-semibold leading-snug">
        <ExternalAnchor href={url} className="inline-flex items-start gap-1.5 hover:underline">
          <NewsHeadline titles={titles} />
          <ExternalLink className="mt-1 size-3.5 shrink-0 text-app-faint" aria-hidden />
        </ExternalAnchor>
      </h3>
      <OriginalTitle titles={titles} />
      {tag && <p className="mt-1 text-label text-app-muted">{tag}</p>}
    </article>
  );
}
