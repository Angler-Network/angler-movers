import type { WhoKnewNote } from '@angler-movers/core';
import { BackLink } from '@/components/layout/back-link.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { NewsCard } from '@/components/note/sources/news-card.tsx';
import { Card } from '@/components/ui/card.tsx';
import { TokenAvatar } from '@/components/ui/token/token-avatar.tsx';
import { buyersLine, loadConfig, windowText } from '@/src/core.ts';
import { shown } from '@/src/lib/cache/shown.ts';
import { windowCoverage } from '@/src/who-knew/who-knew.ts';

/** Said for a stored note written under rules that have changed. */
const HIDDEN = 'This note is no longer shown: the rules for notes changed after it was written.';

/**
 * The page of a note written under earlier rules. Its text is hidden, because the wording rules changed
 * since; the page says so and gives the news and, when the stored note passes today's grounding
 * check, the summary line of its figures.
 */
export function EarlierNote({ note }: { note: WhoKnewNote }) {
  const config = loadConfig();
  const grounded = shown([note]).length > 0;
  const buyers = grounded ? buyersLine(note) : undefined;
  return (
    <>
      <BackLink href="/who-knew/buyers">Repeat early buyers</BackLink>
      <div className="mb-4 flex items-center gap-3">
        <TokenAvatar symbol={note.token.symbol} image={note.token.image} size="detail" />
        <span className="text-title font-semibold">{note.token.symbol}</span>
      </div>
      <h1 className="mb-4 text-section font-semibold leading-tight">{HIDDEN}</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Card title="The news">
          <NewsCard
            url={note.news.url}
            title={note.news.title}
            originalTitle={note.news.originalTitle}
            lang={note.news.lang}
            publishedAt={note.news.publishedAt}
          />
        </Card>
        {buyers && (
          <Card title="What the stored note held">
            <p className="text-body">
              {buyers}; {windowText(windowCoverage(note.evidence) === 'complete')}.
            </p>
          </Card>
        )}
      </div>
      {buyers && <CoingeckoAttribution url={config.attribution.coingeckoUrl} always />}
    </>
  );
}
