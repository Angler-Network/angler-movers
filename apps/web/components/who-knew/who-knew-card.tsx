import type { Config, WhoKnewNote } from '@angler-movers/core';
import { DemoBadge } from '@/components/layout/demo-badge.tsx';
import { EnglishSummary, LanguageTag } from '@/components/note/sources/news-language.tsx';
import { NewsHeadline, OriginalTitle } from '@/components/note/sources/news-title.tsx';
import { CoverageBadge } from '@/components/note/text/coverage-badge.tsx';
import { ScoreBox } from '@/components/ui/badge/score-box.tsx';
import { SeverityBadge } from '@/components/ui/badge/severity-badge.tsx';
import { SymbolChip } from '@/components/ui/badge/symbol-chip.tsx';
import { RelativeTime } from '@/components/ui/relative-time.tsx';
import { NewsRow } from '@/components/ui/table/news-row.tsx';
import { TokenAvatar } from '@/components/ui/token/token-avatar.tsx';
import { hasFlow, newsTitles, noFlowLine, VERDICT_TEXT } from '@/src/core.ts';
import { hostOf, searchText } from '@/src/lib/format/format.ts';
import { noteVerdict } from '@/src/notes/view/verdict.ts';
import { cardLine } from '@/src/who-knew/who-knew-card.ts';

const UNUSUAL = new Set(['unusual-buying', 'unusual-selling']);

/** The host of the news link, the source line of the row; nothing when the link does not parse. */
function sourceOf(url: string): string | undefined {
  try {
    return hostOf(url);
  } catch {
    return undefined;
  }
}

/**
 * A Who knew note as a row of a news feed: the token, a tag when the flow before the news was
 * unusual, the source and the age of the news; the headline, which links to the note; the flow
 * before it and the window the trades cover; the token with the direction of the price after, whose
 * change ends the first line. The figures are plain text here and linked to their sources on the note.
 */
export function WhoKnewCard({ note, config }: { note: WhoKnewNote; config: Config }) {
  const verdict = noteVerdict(note, config);
  const flow = hasFlow(note);
  const line = flow ? cardLine(note) : undefined;
  const unusual = verdict !== undefined && UNUSUAL.has(verdict.label);
  const source = sourceOf(note.news.url);
  const after = line?.after;
  const titles = newsTitles(note.news);
  return (
    <li data-mint={note.token.mint} data-search={searchText(note.token)}>
      <NewsRow
        edge={unusual ? 'important' : 'none'}
        icon={<TokenAvatar symbol={note.token.symbol} image={note.token.image} size="row" />}
        meta={
          <>
            {unusual && verdict && (
              <SeverityBadge severity="important" label={VERDICT_TEXT[verdict.label]} />
            )}
            {flow && <CoverageBadge note={note} quiet />}
            {source && <span>{source}</span>}
            <LanguageTag language={note.news.language} />
            {note.demo && !config.demoMode && <DemoBadge />}
            <span className="whitespace-nowrap tabular-nums">
              <span className="sr-only">Published </span>
              <RelativeTime iso={note.news.publishedAt} />
            </span>
          </>
        }
        end={
          after && (
            <ScoreBox tone={unusual ? 'important' : 'neutral'} title="Price change after the news">
              <span className="sr-only">Price after </span>
              {after.text}
            </ScoreBox>
          )
        }
        headline={<NewsHeadline titles={titles} />}
        href={`/who-knew/${note.id}`}
        summary={
          <>
            <OriginalTitle titles={titles} />
            <EnglishSummary summary={note.news.summary} max={config.webCardSummaryChars} />
            {flow ? (
              line && (
                <p className="mt-0.5">
                  <span className="text-app-ink">{line.figures.join(' · ')}</span>
                  {!unusual && verdict && ` · ${VERDICT_TEXT[verdict.label]}`}
                  {line.window && ` · Trades before: ${line.window}`}
                </p>
              )
            ) : (
              <p className="mt-0.5">{noFlowLine(note)}</p>
            )}
          </>
        }
        chips={
          after?.direction ? (
            <SymbolChip symbol={note.token.symbol} up={after.direction === 'up'} />
          ) : (
            <span className="text-[13px] font-semibold text-app-ink">{note.token.symbol}</span>
          )
        }
      />
    </li>
  );
}
