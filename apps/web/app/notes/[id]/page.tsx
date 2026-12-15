import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/layout/back-link.tsx';
import { DemoBadge } from '@/components/layout/demo-badge.tsx';
import { EvidenceTable } from '@/components/note/figures/evidence-table.tsx';
import { HoldersCard } from '@/components/note/figures/holders-card.tsx';
import { SplitBar } from '@/components/note/figures/split-bar.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { AttributionLine } from '@/components/note/sources/attribution-line.tsx';
import { NewsCard } from '@/components/note/sources/news-card.tsx';
import { SourceChips } from '@/components/note/sources/source-chips.tsx';
import { DetectToNoteLine } from '@/components/note/text/lead-line.tsx';
import { NoteText } from '@/components/note/text/note-text.tsx';
import { SentenceList } from '@/components/note/text/sentence-list.tsx';
import { WrittenBy } from '@/components/note/text/written-by.tsx';
import { Badge } from '@/components/ui/badge/badge.tsx';
import { ChangeBadge } from '@/components/ui/badge/change-badge.tsx';
import { Card, FoldCard } from '@/components/ui/card.tsx';
import { MintLine } from '@/components/ui/token/mint-line.tsx';
import { TokenAvatar } from '@/components/ui/token/token-avatar.tsx';
import {
  causeLabel,
  causeOf,
  evidenceById,
  formatTime,
  holderView,
  loadConfig,
  moveSplitViews,
  NAME_NEWS_PREFIX,
  showsCoingecko,
} from '@/src/core.ts';
import { getNote } from '@/src/notes/notes.ts';
import { moveShare } from '@/src/notes/share/note-share.ts';
import { shareMetadata } from '@/src/notes/share/share.ts';
import { coingeckoAttribution } from '@/src/notes/view/attribution.ts';
import { figuresAt } from '@/src/notes/view/figures-at.ts';
import { sourceChips } from '@/src/notes/view/source-chip.ts';
import { runOrigin } from '@/src/run/recorded-run.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const config = loadConfig();
  const note = await getNote(config, (await params).id);
  if (!note) return {};
  const { title, description } = moveShare(note, config);
  const share = shareMetadata(title, description, config.noteBaseUrl, `/notes/${note.id}/image`, {
    path: `/notes/${note.id}`,
  });
  return {
    title,
    ...share,
    // The same note as JSON, for an agent or a script.
    alternates: { ...share.alternates, types: { 'application/json': `/api/moves/${note.id}` } },
  };
}

export default async function NotePage({ params }: Props) {
  const config = loadConfig();
  const note = await getNote(config, (await params).id);
  if (!note) notFound();

  const { move, draft, evidence, followUp } = note;
  const byId = evidenceById(evidence);
  const followUpById = followUp && evidenceById([...evidence, ...followUp.evidence]);
  const news = evidence.filter((item) => item.kind === 'news');

  const splits = moveSplitViews(evidence, config.backtest.sizeFlatPct);
  const holders = holderView(evidence);
  const attribution = coingeckoAttribution(config);
  return (
    <>
      <BackLink href="/">All moves</BackLink>

      <div className="mb-4 flex items-center gap-3">
        <TokenAvatar symbol={move.token.symbol} image={move.token.image} size="detail" />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-title font-semibold">{move.token.symbol}</span>
            <span className="text-body text-app-muted">{move.token.name}</span>
          </div>
          <MintLine mint={move.token.mint} />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label text-app-muted">
            <ChangeBadge move={move} />
            <Badge title="By fixed rules over the stored figures">
              {causeLabel(causeOf(move, note.evidence, config.evidence))}
            </Badge>
            <time dateTime={note.createdAt}>{formatTime(note.createdAt)}</time>
            {note.demo && <DemoBadge />}
          </div>
          <DetectToNoteLine
            note={note}
            asked={runOrigin(note.move, config.detector.thresholdPct) === 'asked'}
            className="mt-1 text-label text-app-muted"
          />
        </div>
      </div>

      <WrittenBy kind="move" className="mb-1" />
      <p className="mb-2 text-label text-app-muted">
        Figures as read at <time dateTime={figuresAt(note)}>{formatTime(figuresAt(note))}</time>.
        The price of a fast token can be far from it minutes later.
      </p>
      <h1 className="mb-4 text-section font-semibold leading-tight">
        <NoteText text={draft.headline} byId={byId} />
      </h1>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Card>
          <SentenceList sentences={draft.sentences} byId={byId} />
          {showsCoingecko(note) && (
            <AttributionLine text={attribution.text} url={attribution.url} className="mt-2" />
          )}
        </Card>

        {(note.sections ?? []).map((section) => (
          <Card key={section.title} title={section.title}>
            <SentenceList sentences={section.sentences} byId={byId} />
          </Card>
        ))}

        {followUp && followUpById && (
          <Card title="One-hour check">
            <SentenceList sentences={followUp.sentences} byId={followUpById} />
          </Card>
        )}

        {news.length > 0 && (
          <Card title="News">
            {news.map((item) => {
              const split = splits.find((s) => s.headline === String(item.value));
              return (
                <div key={item.id}>
                  <NewsCard
                    url={item.source.url}
                    title={String(item.value)}
                    originalTitle={item.source.originalTitle}
                    lang={item.source.lang}
                    publishedAt={split?.publishedAt ?? item.source.publishedAt}
                    tag={item.label.startsWith(NAME_NEWS_PREFIX) ? item.label : undefined}
                  />
                  {split && (
                    <div className="mb-3 px-1">
                      <SplitBar split={split} />
                    </div>
                  )}
                </div>
              );
            })}
          </Card>
        )}

        {holders && <HoldersCard view={holders} byId={byId} attribution={attribution} />}

        <FoldCard title="Data behind the note" hint={`${evidence.length} figures`}>
          <EvidenceTable evidence={evidence} />
          {followUp && (
            <>
              <h3 className="mt-4 mb-2 text-label font-semibold text-app-muted">One-hour check</h3>
              <EvidenceTable evidence={followUp.evidence} />
            </>
          )}
        </FoldCard>

        <SourceChips
          chips={sourceChips(evidence, {
            geckoTerminalApiUrl: config.recorder.geckoTerminalApiUrl,
          })}
        />
      </div>

      <CoingeckoAttribution notes={[note]} url={config.attribution.coingeckoUrl} />
    </>
  );
}
