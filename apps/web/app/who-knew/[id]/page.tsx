import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { BackLink } from '@/components/layout/back-link.tsx';
import { EvidenceGroups } from '@/components/note/figures/evidence-groups.tsx';
import { EvidenceTable } from '@/components/note/figures/evidence-table.tsx';
import { FigureSheet } from '@/components/note/figures/figure-sheet.tsx';
import { FirstPublicationCheck } from '@/components/note/figures/first-publication.tsx';
import { FlowChartCard } from '@/components/note/figures/flow-chart-card.tsx';
import {
  BoughtAndSold,
  PoolSummaryCard,
  PriceAfter,
} from '@/components/note/figures/pool-summary.tsx';
import { SplitBar } from '@/components/note/figures/split-bar.tsx';
import { CommitLine } from '@/components/note/header/commit-line.tsx';
import { EarlierNote } from '@/components/note/header/earlier-note.tsx';
import { NoteFacts } from '@/components/note/header/note-facts.tsx';
import { NoteHeader } from '@/components/note/header/note-header.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { AttributionLine } from '@/components/note/sources/attribution-line.tsx';
import { SourceChips } from '@/components/note/sources/source-chips.tsx';
import { CoverageLine, LimitsLine } from '@/components/note/text/coverage-lines.tsx';
import { SentenceList } from '@/components/note/text/sentence-list.tsx';
import { VerdictBlock } from '@/components/note/text/verdict.tsx';
import { WhyToken } from '@/components/note/text/why-token.tsx';
import { Card, FoldCard } from '@/components/ui/card.tsx';
import { RelativeTime } from '@/components/ui/relative-time.tsx';
import { BuyersTable } from '@/components/who-knew/buyers-table.tsx';
import {
  evidenceById,
  leadPool,
  listedBuyers,
  loadConfig,
  poolBuyersLine,
  priceAfterUpdated,
  sharedInNote,
  storedWalletLines,
  whoKnewSplitView,
} from '@/src/core.ts';
import { whoKnewShare } from '@/src/notes/share/note-share.ts';
import { shareMetadata } from '@/src/notes/share/share.ts';
import { coingeckoAttribution } from '@/src/notes/view/attribution.ts';
import { figureDetails } from '@/src/notes/view/figure-details.ts';
import { sourceChips } from '@/src/notes/view/source-chip.ts';
import { noteVerdict } from '@/src/notes/view/verdict.ts';
import {
  getEarlierWhoKnew,
  getWhoKnew,
  noteIdOfNews,
  repeatBuyersReport,
} from '@/src/who-knew/who-knew.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const config = loadConfig();
  const { id } = await params;
  const note = await getWhoKnew(config, id);
  if (!note) return {};
  const { title, description } = whoKnewShare(note, config);
  const share = shareMetadata(
    title,
    description,
    config.noteBaseUrl,
    `/who-knew/${note.id}/image`,
    {
      path: `/who-knew/${note.id}`,
      publishedTime: note.news.publishedAt,
    },
  );
  return {
    title,
    ...share,
    // The same note as JSON, for an agent or a script.
    alternates: { ...share.alternates, types: { 'application/json': `/api/who-knew/${note.id}` } },
  };
}

export default async function WhoKnewPage({ params }: Props) {
  const config = loadConfig();
  const { id } = await params;
  // The id Angler gives is the news id; a note's own id is `<news id>-<mint>`.
  if (/^\d+$/.test(id)) {
    const noteId = await noteIdOfNews(config, id);
    if (noteId) redirect(`/who-knew/${noteId}`);
  }
  const note = await getWhoKnew(config, id);
  if (!note) {
    const earlier = await getEarlierWhoKnew(config, id);
    if (earlier) return <EarlierNote note={earlier} />;
    notFound();
  }

  const { draft, evidence } = note;
  const wallets = { lines: await storedWalletLines(config), rules: config.whoKnew };
  const shared = sharedInNote((await repeatBuyersReport(config)).buyers, note.id);
  const byId = evidenceById(evidence);
  const verdict = noteVerdict(note, config);
  const pools = note.summary ?? [];
  const lead = leadPool(pools, byId);
  const others = pools.filter((pool) => pool !== lead);
  // The card in the list counts the buyers of every pool; this section shows the lead pool's.
  const inLead = lead ? listedBuyers({ summary: [lead], evidence: note.evidence }) : 0;
  const inOthers = listedBuyers(note) - inLead;

  const split = whoKnewSplitView(note, config);
  const attribution = coingeckoAttribution(config);
  const main = (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {verdict && <VerdictBlock verdict={verdict} byId={byId} />}
      {split && (
        <Card title="Before and after the publication">
          <SplitBar split={split} />
          <p className="mt-2 text-label text-app-muted">
            The move runs from the start of the window before the publication to the end of the
            price-after horizon, on the minute closes the chart below draws.
          </p>
        </Card>
      )}
      <FlowChartCard note={note} attribution={attribution} />
      {lead && (
        <Card title="Buyers before publication">
          {(inLead > 0 || inOthers > 0) && (
            <p className="mb-2 text-body text-app-muted">{poolBuyersLine(inLead, inOthers)}</p>
          )}
          {lead.buyers.length > 0 ? (
            <BuyersTable buyers={lead.buyers} byId={byId} wallets={wallets} shared={shared} />
          ) : (
            <p className="text-body text-app-muted">No buyer is listed for this pool.</p>
          )}
          <BoughtAndSold summary={lead} byId={byId} />
          <AttributionLine text={attribution.text} url={attribution.url} className="mt-2" />
        </Card>
      )}
      {note.firstPublication && (
        <Card title="First publication check">
          <FirstPublicationCheck check={note.firstPublication} lead={lead?.pool} byId={byId} />
        </Card>
      )}
      <div className="space-y-1 px-1">
        {lead && <CoverageLine summary={lead} byId={byId} />}
        <LimitsLine />
        <CommitLine note={note} />
      </div>
      <div className="grid gap-3">
        {note.why && (
          <FoldCard title={`Why this news is linked to ${note.token.symbol}`}>
            <WhyToken why={note.why} byId={byId} />
          </FoldCard>
        )}
        {others.length > 0 && (
          <FoldCard title="Other pools" hint={`${others.length}`}>
            <div className="grid gap-4">
              {others.map((summary) => (
                <PoolSummaryCard key={summary.pool} summary={summary} byId={byId} />
              ))}
            </div>
          </FoldCard>
        )}
        <FoldCard title="Audit trail: every sentence and its source">
          <p className="mb-2 text-body text-app-muted">
            Written <RelativeTime iso={note.createdAt} />
            {note.priceAfter?.refreshedAt && <>. {priceAfterUpdated(note)}</>}.
          </p>
          {pools.map(
            (summary) =>
              summary.after && <PriceAfter key={summary.pool} after={summary.after} byId={byId} />,
          )}
          <SentenceList sentences={draft.sentences} byId={byId} />
        </FoldCard>
        {pools.length > 0 ? (
          <EvidenceGroups evidence={evidence} summary={pools} />
        ) : (
          <FoldCard title={`Data (${evidence.length} figures)`}>
            <EvidenceTable evidence={evidence} />
          </FoldCard>
        )}
        <SourceChips
          chips={sourceChips(evidence, {
            geckoTerminalApiUrl: config.recorder.geckoTerminalApiUrl,
          })}
        />
      </div>
    </div>
  );

  return (
    <>
      <div className="min-[1100px]:relative min-[1100px]:left-1/2 min-[1100px]:w-[min(var(--container-note),calc(100vw-2rem))] min-[1100px]:-translate-x-1/2">
        <div className="min-[1100px]:max-w-[calc(100%-var(--spacing-note-rail)-2rem)]">
          <BackLink href="/who-knew">All Who knew notes</BackLink>
          <NoteHeader note={note} />
        </div>
        <div className="grid gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_var(--spacing-note-rail)] min-[1100px]:items-start min-[1100px]:gap-x-8">
          {main}
          <aside aria-label="About this note">
            <NoteFacts note={note} lead={lead} byId={byId} />
          </aside>
        </div>
      </div>

      <FigureSheet details={figureDetails(note, config)} />
      <CoingeckoAttribution notes={[note]} url={config.attribution.coingeckoUrl} />
    </>
  );
}
