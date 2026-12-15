import type { Grade } from '@angler-movers/core';
import Link from 'next/link';
import { DemoBadge } from '@/components/layout/demo-badge.tsx';
import { AttributionLine } from '@/components/note/sources/attribution-line.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { marketTable as M } from '@/components/ui/table/market-table.ts';
import { TokenAvatar } from '@/components/ui/token/token-avatar.tsx';
import { changeDirection, formatTime, formatUsd, formatValue } from '@/src/core.ts';
import { callText, edgePercent } from '@/src/grades/grade-card.ts';
import { TONE } from '@/src/lib/format/format.ts';
import type { Attribution } from '@/src/notes/view/attribution.ts';

export const REASONS: Record<Extract<Grade['outcome'], { status: 'ungraded' }>['reason'], string> =
  {
    start_missing: 'No candle ended before the note.',
    start_too_old: 'The last candle before the note ended too long before it.',
    end_missing: 'No candle ended before the end of the hour.',
    end_too_old: 'The last candle before the end of the hour ended too long before it.',
    pool_not_found: 'CoinGecko no longer has the pool.',
    read_failed: 'The candles could not be read.',
    price_jump:
      'One trade in a near-empty pool can make this jump; nobody could sell at that price. Not counted.',
  };

/** The price jump of an ungraded hour, from the prices kept with it: "Rose 798× in the hour, $a to $b." */
function jumpText(outcome: Extract<Grade['outcome'], { status: 'ungraded' }>): string | undefined {
  if (!outcome.start || !outcome.end) return undefined;
  const times = Math.floor(outcome.end.usd / outcome.start.usd).toLocaleString('en-US');
  return `Rose ${times}× in the hour, ${formatUsd(outcome.start.usd)} to ${formatUsd(outcome.end.usd)}.`;
}

const HIDDEN = 'The note text is hidden: the rules for notes changed after it was written.';

const HEAD = ['Token', 'Size call', 'Risk call', 'Direction', 'Change', 'Low'];
const RIGHT: ReadonlySet<string> = new Set(['Change', 'Low']);

type Kind = 'size' | 'risk' | 'direction';
export const CALL_ORDER: readonly Kind[] = ['size', 'risk', 'direction'];

const pct = (value: number) => formatValue({ kind: 'price_change', value, unit: 'pct' });

const Missing = ({ what }: { what: string }) => (
  <span className={M.missing}>
    —<span className="sr-only">{what}</span>
  </span>
);

/** What a note stated for one call and how the hour graded it: undefined `hit` is a call not stated, or not graded. */
type Call = { text: string; detail?: string; title?: string; hit?: boolean };

/** The calls of a grade in table order; a note of the first rule stated a size band and a direction, and no risk call. */
export function callsOf(grade: Grade): Partial<Record<Kind, Call>> {
  const { expected, outcome } = grade;
  const graded = outcome.status === 'graded' ? outcome : undefined;
  if (!('rule' in expected)) {
    const old = graded && !('calls' in graded) ? graded : undefined;
    return {
      size: { text: `band ${expected.band}`, ...(old && { hit: old.bandHit }) },
      direction: { text: expected.direction, ...(old && { hit: old.directionHit }) },
    };
  }
  const hitOf = (kind: Kind) => (graded && 'calls' in graded ? graded.calls[kind]?.hit : undefined);
  const result: Partial<Record<Kind, Call>> = {};
  for (const kind of CALL_ORDER) {
    const name = expected[kind];
    if (name === undefined) continue;
    const full = callText(kind, name, expected.edges.crashPct);
    const hit = hitOf(kind);
    result[kind] =
      kind === 'risk'
        ? {
            text: name === 'crash' ? 'a drop' : 'no drop',
            detail: `of ${edgePercent(expected.edges.crashPct)} or more`,
            title: full,
            ...(hit !== undefined && { hit }),
          }
        : { text: full, ...(hit !== undefined && { hit }) };
  }
  return result;
}

/** A stated call and, under it, its result: a hit, a miss, or the call left unstated. */
function CallCell({ call, graded }: { call: Call | undefined; graded: boolean }) {
  if (!call) {
    return <span className={M.muted}>not stated</span>;
  }
  return (
    <span title={call.title}>
      <span className="text-app-ink">{call.text}</span>
      {call.detail && <span className={`text-[11px] ${M.muted}`}> {call.detail}</span>}
      {graded &&
        (call.hit === undefined ? (
          <span className={`block text-[11px] ${M.muted}`}>not stated</span>
        ) : (
          <span
            className={`block text-[11px] font-medium ${call.hit ? 'text-app-accent' : 'text-app-danger'}`}
          >
            {call.hit ? 'hit' : 'miss'}
          </span>
        ))}
    </span>
  );
}

/** One graded note: a row of the market table. `noteShown` is false for a note of an earlier version: its grade stays, its text is hidden. */
function GradeRow({ grade, demo, noteShown }: { grade: Grade; demo: boolean; noteShown: boolean }) {
  const { token, outcome } = grade;
  const calls = callsOf(grade);
  const graded = outcome.status === 'graded';
  return (
    <tr className={M.row}>
      <td className={M.tdLeft}>
        <span className="flex items-center gap-2">
          <TokenAvatar symbol={token.symbol} size="row" />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5" title={token.name}>
              {noteShown ? (
                <Link
                  href={`/notes/${grade.noteId}`}
                  className="text-[13px] font-semibold text-app-ink hover:underline"
                >
                  {token.symbol}
                  <span className="sr-only">, the note</span>
                </Link>
              ) : (
                <span className="text-[13px] font-semibold text-app-ink">{token.symbol}</span>
              )}
              {demo && <DemoBadge />}
            </span>
            <time dateTime={grade.notedAt} className={`block text-[11px] ${M.muted}`}>
              {formatTime(grade.notedAt)}
            </time>
            {!noteShown && (
              <span title={HIDDEN} className={`block text-[11px] ${M.muted}`}>
                Note text hidden<span className="sr-only">: {HIDDEN}</span>
              </span>
            )}
          </span>
        </span>
      </td>
      {CALL_ORDER.map((kind) => (
        <td key={kind} className={M.tdLeft}>
          <CallCell call={calls[kind]} graded={graded} />
        </td>
      ))}
      {outcome.status === 'graded' ? (
        <>
          <td className={M.td}>
            <ExternalAnchor
              href={grade.source.url}
              title={`${formatUsd(outcome.start.usd)} to ${formatUsd(outcome.end.usd)}, from CoinGecko pool candles`}
              className={`font-semibold hover:underline ${TONE[changeDirection(outcome.returnPct)]}`}
            >
              {pct(outcome.returnPct)}
              <span className="sr-only">, price source: CoinGecko pool candles</span>
            </ExternalAnchor>
          </td>
          <td className={M.td}>
            {'calls' in outcome ? (
              outcome.maxDropPct === null ? (
                <Missing what="no low read" />
              ) : (
                pct(outcome.maxDropPct)
              )
            ) : (
              <span className={M.muted}>
                {outcome.realizedDirection}, {outcome.realizedBand}
              </span>
            )}
          </td>
        </>
      ) : (
        <td colSpan={2} className={`${M.tdLeft} ${M.muted} max-w-48 whitespace-normal`}>
          <ExternalAnchor href={grade.source.url} className="hover:underline">
            Ungraded.
          </ExternalAnchor>{' '}
          <span className="text-[11px] leading-tight">
            {jumpText(outcome) && <>{jumpText(outcome)} </>}
            {REASONS[outcome.reason]}
          </span>
        </td>
      )}
    </tr>
  );
}

/**
 * The graded notes as the Angler Trade markets table: a card with a title and a subtitle, an 11 px
 * faint header, 48 px rows. Each call has its result under it; the change links to the candles it was
 * read from. The table scrolls sideways inside its card on a narrow screen.
 */
export function GradesTable({
  title,
  subtitle,
  grades,
  demo,
  shown,
  attribution,
}: {
  title: string;
  subtitle: string;
  /** The grades are read against CoinGecko candles: the line sits in the header, by the data. */
  attribution: Attribution;
  grades: readonly Grade[];
  demo: boolean;
  /** Whether the text of a note is shown; a note of an earlier version keeps its grade and hides its text. */
  shown: (noteId: string) => boolean;
}) {
  return (
    <section className={M.frame} aria-label={title}>
      <header className={M.header}>
        <h2 className={M.title}>{title}</h2>
        <p className={M.subtitle}>{subtitle}</p>
        <AttributionLine text={attribution.text} url={attribution.url} className="sm:ml-auto" />
      </header>
      <div className={M.scroll}>
        <table className={M.table}>
          <thead className={M.head}>
            <tr>
              {HEAD.map((name) => (
                <th
                  key={name}
                  scope="col"
                  className={`whitespace-nowrap ${RIGHT.has(name) ? M.th : M.thLeft}`}
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grades.map((grade) => (
              <GradeRow
                key={grade.noteId}
                grade={grade}
                demo={demo}
                noteShown={shown(grade.noteId)}
              />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
