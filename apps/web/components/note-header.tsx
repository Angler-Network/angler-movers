import type { WhoKnewNote } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { CoverageBadge } from '@/components/coverage-badge';
import { DemoBadge } from '@/components/demo-badge';
import { ExternalAnchor } from '@/components/external-link';
import { EnglishSummary, LanguageTag } from '@/components/news-language';
import { NewsHeadline, OriginalTitle } from '@/components/news-title';
import { RelativeTime } from '@/components/relative-time';
import { TokenAvatar } from '@/components/token-avatar';
import { WrittenBy } from '@/components/written-by';
import { newsTitles } from '@/src/core';
import { hostOf } from '@/src/format';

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
