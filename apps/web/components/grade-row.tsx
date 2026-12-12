import type { Grade } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/badge';
import { DemoBadge } from '@/components/demo-badge';
import { ExternalAnchor } from '@/components/external-link';
import { NoteRow } from '@/components/list-card';
import { TokenAvatar } from '@/components/token-avatar';
import { formatTime, formatUsd, formatValue } from '@/src/core';
import { CALL_TITLES, callText } from '@/src/grade-card';

const REASONS: Record<Extract<Grade['outcome'], { status: 'ungraded' }>['reason'], string> = {
  start_missing: 'No candle ended before the note.',
  start_too_old: 'The last candle before the note ended too long before it.',
  end_missing: 'No candle ended before the end of the hour.',
  end_too_old: 'The last candle before the end of the hour ended too long before it.',
  pool_not_found: 'CoinGecko no longer has the pool.',
  read_failed: 'The candles could not be read.',
};

function Result({ hit, label }: { hit: boolean | undefined; label: string }) {
  if (hit === undefined) {
    return <Badge className="font-medium">{label} not stated</Badge>;
  }
  return (
    <Badge tone={hit ? 'up' : 'down'} className="font-medium">
      {label} {hit ? 'hit' : 'miss'}
    </Badge>
  );
}

const CALL_ORDER = ['size', 'risk', 'direction'] as const;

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
      heading={
        <>
          <span className="text-body font-semibold">{token.symbol}</span>
          <span className="truncate text-label text-app-muted">{token.name}</span>
        </>
      }
      badges={demo ? <DemoBadge /> : undefined}
      time={<time dateTime={grade.notedAt}>{formatTime(grade.notedAt)}</time>}
    >
      <p className="mt-1 text-body text-app-muted">
        {'rule' in expected ? (
          CALL_ORDER.flatMap((kind) =>
            expected[kind] === undefined
              ? []
              : [
                  <span key={kind} className="mr-3">
                    {CALL_TITLES[kind]}{' '}
                    <strong className="text-app-ink">
                      {callText(kind, expected[kind], expected.edges.crashPct)}
                    </strong>
                  </span>,
                ],
          )
        ) : (
          <>
            Expected <strong className="text-app-ink">{expected.direction}</strong>, size band{' '}
            <strong className="text-app-ink">{expected.band}</strong>
          </>
        )}
      </p>
      {outcome.status === 'graded' ? (
        <>
          <p className="mt-1 text-title font-semibold tabular-nums">
            {formatValue({ kind: 'price_change', value: outcome.returnPct, unit: 'pct' })}
            <span className="ml-2 text-body font-normal text-app-muted">
              {formatUsd(outcome.start.usd)} to {formatUsd(outcome.end.usd)}
              {'calls' in outcome
                ? outcome.maxDropPct === null
                  ? ''
                  : `, lowest ${formatValue({ kind: 'price_change', value: outcome.maxDropPct, unit: 'pct' })}`
                : `, ${outcome.realizedDirection}, ${outcome.realizedBand}`}
            </span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {'calls' in outcome ? (
              CALL_ORDER.flatMap((kind) => {
                const call = outcome.calls[kind];
                return call ? [<Result key={kind} hit={call.hit} label={CALL_TITLES[kind]} />] : [];
              })
            ) : (
              <>
                <Result hit={outcome.directionHit} label="Direction" />
                <Result hit={outcome.bandHit} label="Size band" />
              </>
            )}
          </div>
        </>
      ) : (
        <p className="mt-1 text-body text-app-muted">Ungraded. {REASONS[outcome.reason]}</p>
      )}
      <p className="mt-2 flex flex-wrap items-center gap-3 text-label">
        {noteShown ? (
          <Link href={`/notes/${grade.noteId}`} className="underline">
            The note
          </Link>
        ) : (
          <span className="text-app-muted">
            The note text is hidden: the rules for notes changed after it was written.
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
