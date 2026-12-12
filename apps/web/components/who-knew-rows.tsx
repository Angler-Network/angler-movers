import type { Config, WhoKnewNote } from '@angler-movers/core';
import { Badge } from '@/components/badge';
import { BuyersBadge } from '@/components/buyers-badge';
import { CoverageBadge } from '@/components/coverage-badge';
import { DemoBadge } from '@/components/demo-badge';
import { ListCard, NoteRow } from '@/components/list-card';
import { NetFlowBar } from '@/components/net-flow-bar';
import { EnglishSummary, LanguageTag } from '@/components/news-language';
import { TokenAvatar } from '@/components/token-avatar';
import { VerdictLine, VerdictPill } from '@/components/verdict';
import { evidenceById, formatTime, hasFlow, noFlowLine } from '@/src/core';
import { searchText } from '@/src/format';
import { noteVerdict } from '@/src/verdict';

/** The Who knew notes as a list of rows: the token, the verdict, the news and the flow around it. */
export function WhoKnewRows({ notes, config }: { notes: readonly WhoKnewNote[]; config: Config }) {
  return (
    <ListCard>
      {notes.map((note) => {
        const verdict = noteVerdict(note, config);
        return (
          <NoteRow
            key={note.id}
            href={`/who-knew/${note.id}`}
            mint={note.token.mint}
            search={searchText(note.token)}
            avatar={<TokenAvatar symbol={note.token.symbol} image={note.token.image} />}
            heading={<span className="text-body font-semibold">{note.token.symbol}</span>}
            badges={
              <>
                {hasFlow(note) ? (
                  <>
                    {verdict && <VerdictPill verdict={verdict} />}
                    <BuyersBadge note={note} />
                    <CoverageBadge note={note} quiet />
                  </>
                ) : (
                  <Badge tone="muted">{noFlowLine(note)}</Badge>
                )}
                <LanguageTag language={note.news.language} />
                {note.demo && !config.demoMode && <DemoBadge />}
              </>
            }
          >
            <p className="mt-0.5 text-title font-semibold leading-snug">{note.news.title}</p>
            <EnglishSummary summary={note.news.summary} max={config.webCardSummaryChars} />
            <p className="text-label text-app-muted">
              <time dateTime={note.news.publishedAt}>
                Published {formatTime(note.news.publishedAt)}
              </time>
            </p>
            {verdict && <VerdictLine verdict={verdict} byId={evidenceById(note.evidence)} />}
            <NetFlowBar note={note} />
          </NoteRow>
        );
      })}
    </ListCard>
  );
}
