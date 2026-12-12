import type { Config, WhoKnewNote } from '@angler-movers/core';
import Link from 'next/link';
import { Badge } from '@/components/badge';
import { CoverageBadge } from '@/components/coverage-badge';
import { DemoBadge } from '@/components/demo-badge';
import { NetFlowBar } from '@/components/net-flow-bar';
import { EnglishSummary, LanguageTag } from '@/components/news-language';
import { RelativeTime } from '@/components/relative-time';
import { TokenAvatar } from '@/components/token-avatar';
import { VerdictPill } from '@/components/verdict';
import { hasFlow, noFlowLine } from '@/src/core';
import { searchText } from '@/src/format';
import { noteVerdict } from '@/src/verdict';
import { type CardFigure, cardLine } from '@/src/who-knew-card';

const PRICE_TONE = { up: 'text-app-up', down: 'text-app-down' } as const;

function Figures({ note }: { note: WhoKnewNote }) {
  const line = cardLine(note);
  if (!line || line.figures.length === 0) return null;
  const figure = ({ text, direction }: CardFigure) =>
    direction ? <span className={`font-medium ${PRICE_TONE[direction]}`}>{text}</span> : text;
  const last = line.figures.length - 1;
  return (
    <p className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 text-body">
      {line.figures.map((item, index) => (
        <span key={item.text}>
          {figure(item)}
          {index < last && <span className="text-app-faint"> ·</span>}
        </span>
      ))}
      {line.window && (
        <span className="text-label text-app-muted">Trades before: {line.window}</span>
      )}
    </p>
  );
}

/**
 * A Who knew note as a card of four rows: the token, the verdict and the age of the news; the
 * headline; one line of figures; the flow bar. The whole card is the link to the note, so the figures
 * are plain text here and linked to their sources on the note.
 */
export function WhoKnewCard({ note, config }: { note: WhoKnewNote; config: Config }) {
  const verdict = noteVerdict(note, config);
  return (
    <li
      data-mint={note.token.mint}
      data-search={searchText(note.token)}
      className="border-b border-app-hairline last:border-b-0"
    >
      <Link href={`/who-knew/${note.id}`} className="block px-4 py-4 hover:bg-app-chip">
        <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-2">
            <TokenAvatar symbol={note.token.symbol} image={note.token.image} size="card" />
            <span className="text-title font-semibold">{note.token.symbol}</span>
          </span>
          {hasFlow(note) ? (
            verdict && <VerdictPill verdict={verdict} />
          ) : (
            <Badge>{noFlowLine(note)}</Badge>
          )}
          {hasFlow(note) && <CoverageBadge note={note} quiet />}
          <LanguageTag language={note.news.language} />
          {note.demo && !config.demoMode && <DemoBadge />}
          <span className="ml-auto whitespace-nowrap text-label text-app-faint">
            <span className="sr-only">Published </span>
            <RelativeTime iso={note.news.publishedAt} short />
          </span>
        </div>
        <p className="mt-1.5 line-clamp-2 text-title font-medium leading-snug">{note.news.title}</p>
        <EnglishSummary summary={note.news.summary} max={config.webCardSummaryChars} />
        {hasFlow(note) && <Figures note={note} />}
        {hasFlow(note) && <NetFlowBar note={note} />}
      </Link>
    </li>
  );
}
