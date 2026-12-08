import { ArrowLeft, ExternalLink, Newspaper } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CoingeckoAttribution } from '@/components/attribution';
import { Card } from '@/components/card';
import { CoverageBadge } from '@/components/coverage-badge';
import { DemoBadge } from '@/components/demo-badge';
import { EvidenceTable } from '@/components/evidence-table';
import { NoteText } from '@/components/note-text';
import { PoolSummaryCard } from '@/components/pool-summary';
import { SourceLinks } from '@/components/source-links';
import { TokenAvatar } from '@/components/token-avatar';
import { evidenceById, loadConfig, toPlainText } from '@/src/core';
import { formatMoment, hostOf } from '@/src/format';
import { getWhoKnew } from '@/src/who-knew';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const note = await getWhoKnew(loadConfig(), (await params).id);
  return note ? { title: `${note.token.symbol}: trades before the news` } : {};
}

export default async function WhoKnewPage({ params }: Props) {
  const config = loadConfig();
  const note = await getWhoKnew(config, (await params).id);
  if (!note) notFound();

  const { token, news, draft, evidence } = note;
  const byId = evidenceById(evidence);
  const tokenPage = evidence.find((item) => item.label === 'Token')?.source.url;

  return (
    <>
      <Link
        href="/who-knew"
        className="mb-4 inline-flex items-center gap-1 text-[13px] text-app-muted hover:text-app-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All Who knew notes
      </Link>

      <div className="mb-4 flex items-center gap-3">
        <TokenAvatar symbol={token.symbol} size="detail" />
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-app-muted">
          {tokenPage ? (
            <a
              href={tokenPage}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[15px] font-semibold text-app-ink underline decoration-app-hairline-strong underline-offset-2"
            >
              {token.symbol}
            </a>
          ) : (
            <span className="text-[15px] font-semibold text-app-ink">{token.symbol}</span>
          )}
          <CoverageBadge note={note} />
          <time dateTime={note.createdAt}>Written {formatMoment(note.createdAt)}</time>
          {note.demo && <DemoBadge />}
        </div>
      </div>

      <h1 className="mb-4 text-2xl font-semibold leading-tight">
        {toPlainText(draft.headline, byId)}
      </h1>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Card title="The news">
          <article className="py-(--news-padding)">
            <div className="flex min-w-0 items-center gap-2 text-[12px] text-app-muted">
              <Newspaper className="size-4 shrink-0 text-app-faint" aria-hidden />
              <span className="min-w-0 truncate font-medium text-app-ink">{hostOf(news.url)}</span>
              <time dateTime={news.publishedAt} className="ml-auto shrink-0 tabular-nums">
                Published {formatMoment(news.publishedAt)}
              </time>
            </div>
            <h2 className="mt-1.5 text-[15px] font-semibold leading-snug">
              <a
                href={news.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-start gap-1.5 hover:underline"
              >
                {news.title}
                <ExternalLink className="mt-1 size-3.5 shrink-0 text-app-faint" aria-hidden />
              </a>
            </h2>
          </article>
        </Card>

        {(note.summary ?? []).map((summary) => (
          <PoolSummaryCard key={summary.pool} summary={summary} byId={byId} />
        ))}

        <Card title="The grounded text">
          <ul className="divide-y divide-app-hairline">
            {draft.sentences.map((sentence) => (
              <li
                key={`${sentence.evidence.join()}:${sentence.text}`}
                className="py-3 text-[15px] leading-relaxed [overflow-wrap:anywhere] first:pt-1"
              >
                <NoteText text={sentence.text} byId={byId} />
                <SourceLinks ids={sentence.evidence} byId={byId} />
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Data behind the note">
          <EvidenceTable evidence={evidence} />
        </Card>
      </div>

      <CoingeckoAttribution notes={[note]} url={config.attribution.coingeckoUrl} />
    </>
  );
}
