import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { CoingeckoAttribution } from '@/components/attribution';
import { BackLink } from '@/components/back-link';
import { Card } from '@/components/card';
import { CoverageBadge } from '@/components/coverage-badge';
import { DemoBadge } from '@/components/demo-badge';
import { EarlierNote } from '@/components/earlier-note';
import { EvidenceGroups } from '@/components/evidence-groups';
import { EvidenceTable } from '@/components/evidence-table';
import { ExternalAnchor } from '@/components/external-link';
import { FlowChartCard } from '@/components/flow-chart-card';
import { NewsCard } from '@/components/news-card';
import { PoolSummaryCard } from '@/components/pool-summary';
import { SentenceList } from '@/components/sentence-list';
import { TokenAvatar } from '@/components/token-avatar';
import { VerdictBlock } from '@/components/verdict';
import { WhyToken } from '@/components/why-token';
import { evidenceById, formatTime, loadConfig, priceAfterUpdated, toPlainText } from '@/src/core';
import { shareMetadata } from '@/src/share';
import { noteVerdict } from '@/src/verdict';
import { getEarlierWhoKnew, getWhoKnew, noteIdOfNews } from '@/src/who-knew';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const config = loadConfig();
  const note = await getWhoKnew(config, (await params).id);
  if (!note) return {};
  const byId = evidenceById(note.evidence);
  const title = toPlainText(note.draft.headline, byId);
  const [lead] = note.draft.sentences;
  return {
    title,
    ...shareMetadata(title, lead ? toPlainText(lead.text, byId) : title, config.noteBaseUrl),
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

  const { token, news, draft, evidence } = note;
  const byId = evidenceById(evidence);
  const verdict = noteVerdict(note, config);
  const tokenPage = evidence.find((item) => item.label === 'Token')?.source.url;

  return (
    <>
      <BackLink href="/who-knew">All Who knew notes</BackLink>

      <div className="mb-4 flex items-center gap-3">
        <TokenAvatar symbol={token.symbol} size="detail" />
        <div className="flex flex-wrap items-center gap-2 text-label text-app-muted">
          {tokenPage ? (
            <ExternalAnchor
              href={tokenPage}
              className="text-title font-semibold text-app-ink underline decoration-app-hairline-strong underline-offset-2"
            >
              {token.symbol}
            </ExternalAnchor>
          ) : (
            <span className="text-title font-semibold text-app-ink">{token.symbol}</span>
          )}
          <CoverageBadge note={note} />
          <time dateTime={note.createdAt}>Written {formatTime(note.createdAt)}</time>
          {note.priceAfter?.refreshedAt && <span>{priceAfterUpdated(note)}</span>}
          {note.demo && <DemoBadge />}
        </div>
      </div>

      <h1 className="mb-4 text-section font-semibold leading-tight">
        {toPlainText(draft.headline, byId)}
      </h1>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {verdict && <VerdictBlock verdict={verdict} byId={byId} />}
        <Card title="The news">
          <NewsCard url={news.url} title={news.title} publishedAt={news.publishedAt} />
          {note.why && <WhyToken why={note.why} byId={byId} />}
        </Card>

        <FlowChartCard note={note} />

        {(note.summary ?? []).map((summary) => (
          <PoolSummaryCard key={summary.pool} summary={summary} byId={byId} />
        ))}

        <Card title="The note, with its sources">
          <SentenceList sentences={draft.sentences} byId={byId} />
        </Card>

        {note.summary && note.summary.length > 0 ? (
          <EvidenceGroups evidence={evidence} summary={note.summary} />
        ) : (
          <Card title="Data behind the note">
            <EvidenceTable evidence={evidence} />
          </Card>
        )}
      </div>

      <CoingeckoAttribution notes={[note]} url={config.attribution.coingeckoUrl} />
    </>
  );
}
