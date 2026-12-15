import type { WhoKnewNote } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { DemoBadge } from '@/components/layout/demo-badge.tsx';
import { EnglishSummary, LanguageTag } from '@/components/note/sources/news-language.tsx';
import { NewsHeadline, OriginalTitle } from '@/components/note/sources/news-title.tsx';
import { CoverageBadge } from '@/components/note/text/coverage-badge.tsx';
import { WrittenBy } from '@/components/note/text/written-by.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { RelativeTime } from '@/components/ui/relative-time.tsx';
import { TokenAvatar } from '@/components/ui/token/token-avatar.tsx';
import { newsTitles } from '@/src/core.ts';
import { hostOf } from '@/src/lib/format/format.ts';

/** The token, the article that came out, where it came from and when. */
export function NoteHeader({ note }: { note: WhoKnewNote }) {
  const { token, news, evidence } = note;
  const tokenPage = evidence.find((item) => item.label === 'Token')?.source.url;
  const titles = newsTitles(news);
  return (
    <header className="mb-4">
      <div className="flex items-center gap-3">
        <TokenAvatar symbol={token.symbol} image={token.image} size="detail" />
        <div className="flex flex-wrap items-center gap-2">
          {tokenPage ? (
            <ExternalAnchor href={tokenPage} className="text-title font-semibold hover:underline">
              {token.symbol}
            </ExternalAnchor>
          ) : (
            <span className="text-title font-semibold">{token.symbol}</span>
          )}
          <LanguageTag language={news.language} />
          <CoverageBadge note={note} />
          {note.demo && <DemoBadge />}
        </div>
      </div>
      <WrittenBy kind="whoknew" className="mt-2" />
      <h1 className="mt-2 text-section font-semibold leading-tight">
        <ExternalAnchor href={news.url} className="inline-flex items-start gap-2 hover:underline">
          <NewsHeadline titles={titles} />
          <ExternalLink className="mt-1.5 size-4 shrink-0 text-app-faint" aria-hidden />
        </ExternalAnchor>
      </h1>
      <OriginalTitle titles={titles} />
      <EnglishSummary summary={news.summary} />
      <p className="mt-1 text-body text-app-muted min-[1100px]:hidden">
        Published <RelativeTime iso={news.publishedAt} />, {hostOf(news.url)}
      </p>
    </header>
  );
}
