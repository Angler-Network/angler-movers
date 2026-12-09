import type { Grade } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/badge';
import { DemoBadge } from '@/components/demo-badge';
import { ExternalAnchor } from '@/components/external-link';
import { NoteRow } from '@/components/list-card';
import { TokenAvatar } from '@/components/token-avatar';
import { formatUsd, formatValue } from '@/src/core';
import { formatMoment } from '@/src/format';

const REASONS: Record<Extract<Grade['outcome'], { status: 'ungraded' }>['reason'], string> = {
  start_missing: 'No candle ended before the note.',
  start_too_old: 'The last candle before the note ended too long before it.',
  end_missing: 'No candle ended before the end of the hour.',
  end_too_old: 'The last candle before the end of the hour ended too long before it.',
  pool_not_found: 'CoinGecko no longer has the pool.',
  read_failed: 'The candles could not be read.',
};

function Result({ hit, label }: { hit: boolean; label: string }) {
  return (
    <Badge tone={hit ? 'up' : 'down'} className="font-medium">
      {label} {hit ? 'hit' : 'miss'}
    </Badge>
  );
}

/** `noteShown` is false for a note of an earlier version: its grade stays, its text is hidden. */
export function GradeRow({
  grade,
  demo,
  noteShown,
}: {
  grade: Grade;
  demo: boolean;
  noteShown: boolean;
}) {
  const { token, expected, outcome } = grade;
  return (
    <NoteRow
      avatar={<TokenAvatar symbol={token.symbol} />}
      top={
        <>
          <span className="text-small font-semibold">{token.symbol}</span>
          <span className="truncate text-caption text-app-muted">{token.name}</span>
          {demo && <DemoBadge />}
          <time
            dateTime={grade.notedAt}
            className="ml-auto shrink-0 text-caption tabular-nums text-app-muted"
          >
            {formatMoment(grade.notedAt)}
          </time>
        </>
      }
    >
      <p className="mt-1 text-small text-app-muted">
        Expected <strong className="text-app-ink">{expected.direction}</strong>, size band{' '}
        <strong className="text-app-ink">{expected.band}</strong>
      </p>
      {outcome.status === 'graded' ? (
        <>
          <p className="mt-1 text-lead font-semibold tabular-nums">
            {formatValue({ kind: 'price_change', value: outcome.returnPct, unit: 'pct' })}
            <span className="ml-2 text-small font-normal text-app-muted">
              {formatUsd(outcome.start.usd)} to {formatUsd(outcome.end.usd)},{' '}
              {outcome.realizedDirection}, {outcome.realizedBand}
            </span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Result hit={outcome.directionHit} label="Direction" />
            <Result hit={outcome.bandHit} label="Size band" />
          </div>
        </>
      ) : (
        <p className="mt-1 text-small text-app-muted">Ungraded. {REASONS[outcome.reason]}</p>
      )}
      <p className="mt-2 flex flex-wrap items-center gap-3 text-caption">
        {noteShown ? (
          <Link href={`/notes/${grade.noteId}`} className="underline">
            The note
          </Link>
        ) : (
          <span className="text-app-muted">
            The note text is from an earlier version and is hidden.
          </span>
        )}
        <ExternalAnchor
          href={grade.source.url}
          className="inline-flex items-center gap-1 underline"
        >
          Price source: CoinGecko pool candles
          <ExternalLink className="size-3" aria-hidden />
        </ExternalAnchor>
      </p>
    </NoteRow>
  );
}
