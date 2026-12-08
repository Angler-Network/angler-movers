import type { Grade } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/badge';
import { DemoBadge } from '@/components/demo-badge';
import { ExternalAnchor } from '@/components/external-link';
import { TokenAvatar } from '@/components/token-avatar';
import { formatValue } from '@/src/core';
import { formatMoment } from '@/src/format';

const REASONS: Record<Extract<Grade['outcome'], { status: 'ungraded' }>['reason'], string> = {
  start_missing: 'No candle ended before the note.',
  start_too_old: 'The last candle before the note ended too long before it.',
  end_missing: 'No candle ended before the end of the hour.',
  end_too_old: 'The last candle before the end of the hour ended too long before it.',
  pool_not_found: 'Coingecko no longer has the pool.',
  read_failed: 'The candles could not be read.',
};

function Result({ hit, label }: { hit: boolean; label: string }) {
  return (
    <Badge tone={hit ? 'up' : 'down'} className="font-medium">
      {label} {hit ? 'hit' : 'miss'}
    </Badge>
  );
}

const usd = (value: number) => formatValue({ kind: 'price', value, unit: 'usd' });

export function GradeRow({ grade, demo }: { grade: Grade; demo: boolean }) {
  const { token, expected, outcome } = grade;
  return (
    <li className="flex gap-3 border-b border-app-hairline px-4 py-(--news-padding) last:border-b-0">
      <TokenAvatar symbol={token.symbol} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold">{token.symbol}</span>
          <span className="truncate text-[12px] text-app-muted">{token.name}</span>
          {demo && <DemoBadge />}
          <time
            dateTime={grade.notedAt}
            className="ml-auto shrink-0 text-[12px] tabular-nums text-app-muted"
          >
            {formatMoment(grade.notedAt)}
          </time>
        </div>
        <p className="mt-1 text-[13px] text-app-muted">
          Expected <strong className="text-app-ink">{expected.direction}</strong>, size band{' '}
          <strong className="text-app-ink">{expected.band}</strong>
        </p>
        {outcome.status === 'graded' ? (
          <>
            <p className="mt-1 text-[15px] font-semibold tabular-nums">
              {formatValue({ kind: 'price_change', value: outcome.returnPct, unit: 'pct' })}
              <span className="ml-2 text-[13px] font-normal text-app-muted">
                {usd(outcome.start.usd)} to {usd(outcome.end.usd)}, {outcome.realizedDirection},{' '}
                {outcome.realizedBand}
              </span>
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Result hit={outcome.directionHit} label="Direction" />
              <Result hit={outcome.bandHit} label="Size band" />
            </div>
          </>
        ) : (
          <p className="mt-1 text-[13px] text-app-muted">Ungraded. {REASONS[outcome.reason]}</p>
        )}
        <p className="mt-2 flex flex-wrap items-center gap-3 text-[12px]">
          <Link href={`/notes/${grade.noteId}`} className="underline">
            The note
          </Link>
          <ExternalAnchor
            href={grade.source.url}
            className="inline-flex items-center gap-1 underline"
          >
            Price source: Coingecko pool candles
            <ExternalLink className="size-3" aria-hidden />
          </ExternalAnchor>
        </p>
      </div>
    </li>
  );
}
