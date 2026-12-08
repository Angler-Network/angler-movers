import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CoingeckoAttribution } from '@/components/attribution';
import { Card } from '@/components/card';
import { ChangeBadge } from '@/components/change-badge';
import { EvidenceTable } from '@/components/evidence-table';
import { NewsCard } from '@/components/news-card';
import { NoteText } from '@/components/note-text';
import { SourceLinks } from '@/components/source-links';
import { TokenAvatar } from '@/components/token-avatar';
import { loadConfig } from '@/src/core';
import { formatMoment } from '@/src/format';
import { getNote } from '@/src/notes';
import { toPlainText, toSegments } from '@/src/segments';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const note = await getNote(loadConfig(), (await params).id);
  if (!note) return {};
  return { title: toPlainText(toSegments(note.draft.headline, note.evidence)) };
}

export default async function NotePage({ params }: Props) {
  const config = loadConfig();
  const note = await getNote(config, (await params).id);
  if (!note) notFound();

  const { move, draft, evidence } = note;
  const news = evidence.filter((item) => item.kind === 'news');

  return (
    <>
      <Link
        href="/"
        className="mb-4 inline-flex items-center gap-1 text-[13px] text-app-muted hover:text-app-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All moves
      </Link>

      <div className="mb-4 flex items-center gap-3">
        <TokenAvatar symbol={move.token.symbol} size={48} />
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-semibold">{move.token.symbol}</span>
            <span className="text-[13px] text-app-muted">{move.token.name}</span>
          </div>
          <div className="flex items-center gap-2 text-[12px] text-app-muted">
            <ChangeBadge move={move} />
            <time dateTime={note.createdAt}>{formatMoment(note.createdAt)}</time>
          </div>
        </div>
      </div>

      <h1 className="mb-4 text-2xl font-semibold leading-tight">
        <NoteText segments={toSegments(draft.headline, evidence)} />
      </h1>

      <div className="grid gap-4">
        <Card>
          <ul className="divide-y divide-app-hairline">
            {draft.sentences.map((sentence) => (
              <li
                key={`${sentence.evidence.join()}:${sentence.text}`}
                className="py-3 text-[15px] leading-relaxed first:pt-1"
              >
                <NoteText segments={toSegments(sentence.text, evidence)} />
                <SourceLinks ids={sentence.evidence} evidence={evidence} />
              </li>
            ))}
          </ul>
        </Card>

        {news.length > 0 && (
          <Card title="News">
            {news.map((item) => (
              <NewsCard key={item.id} item={item} />
            ))}
          </Card>
        )}

        <Card title="Data behind the note">
          <EvidenceTable evidence={evidence} />
        </Card>
      </div>

      <CoingeckoAttribution evidence={evidence} url={config.attribution.coingeckoUrl} />
    </>
  );
}
