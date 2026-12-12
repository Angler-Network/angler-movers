import type { Config, ResultGroup, WhoKnewNote } from '@angler-movers/core';
import Link from 'next/link';
import {
  horizonWords,
  plural,
  rankNotes,
  rankRules,
  resultAcross,
  resultRange,
  signedPct,
} from '@/src/core';
import { type Show, viewHref } from '@/src/who-knew-view';

const tone = (pct: number) => (pct > 0 ? 'text-app-up' : pct < 0 ? 'text-app-down' : '');

/**
 * One count of notes. The whole tile opens the list of the notes it counts; the tile of the list
 * shown now is marked and not linked again.
 */
function Tile({
  label,
  count,
  show,
  current,
  median,
}: {
  label: string;
  count: number;
  show: Show;
  current: Show;
  median?: ResultGroup['median'] | undefined;
}) {
  const body = (
    <>
      <dt className="text-label uppercase tracking-wide text-app-faint">{label}</dt>
      <dd className="mt-0.5 text-title font-semibold tabular-nums">{count}</dd>
    </>
  );
  const box = 'flex min-h-11 flex-col rounded-card border px-3 py-2';
  return (
    <div>
      {show === current ? (
        <div aria-current="true" className={`${box} border-app-accent`}>
          {body}
        </div>
      ) : (
        <Link
          href={viewHref({ order: 'strongest', show })}
          className={`${box} border-app-hairline hover:border-app-hairline-strong`}
        >
          {body}
        </Link>
      )}
      {median && (
        <p className="mt-1 px-3 text-label text-app-muted">
          Median after{' '}
          <Link
            href={`/who-knew/${median.noteId}`}
            className={`font-semibold tabular-nums underline ${tone(median.changePct)}`}
          >
            {signedPct(median.changePct)}
          </Link>
        </p>
      )}
    </div>
  );
}

/**
 * The result across every stored Who knew note: how many showed unusual buying or selling before
 * the news, how many showed nothing unusual and how many could not be rated, with the median price
 * change after each unusual group. A count is a count of stored notes; a median is the stored figure
 * of one note (the lower middle one), linked to it. The model writes none of it.
 */
export function WhoKnewResult({
  notes,
  config,
  current = 'all',
  className = '',
}: {
  notes: readonly WhoKnewNote[];
  config: Config;
  /** The filter the list shows now, so its tile is marked. */
  current?: Show;
  className?: string;
}) {
  const result = resultAcross(rankNotes(notes, rankRules(config)));
  const range = resultRange(result);
  if (!range || result.notes === 0) return null;
  const horizon = horizonWords(config.whoKnew.afterHorizonSec);
  return (
    <section
      aria-labelledby="whoknew-result"
      className={`rounded-card border border-app-hairline bg-app-card px-card-x py-3 ${className}`}
    >
      <h2 id="whoknew-result" className="text-body">
        <span className="font-semibold">
          {current === 'all' ? (
            `${result.notes} ${plural(result.notes, 'news item')}`
          ) : (
            <Link href={viewHref({ order: 'newest', show: 'all' })} className="underline">
              {result.notes} {plural(result.notes, 'news item')}
            </Link>
          )}
        </span>{' '}
        <span className="text-app-muted">
          with a note, published {range}. The trades before each:
        </span>
      </h2>
      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile
          label="Unusual buying"
          count={result.buying.count}
          show="buying"
          current={current}
          median={result.buying.median}
        />
        <Tile
          label="Unusual selling"
          count={result.selling.count}
          show="selling"
          current={current}
          median={result.selling.median}
        />
        <Tile label="Nothing unusual" count={result.nothing} show="nothing" current={current} />
        <Tile label="Too little data" count={result.unrated} show="unrated" current={current} />
      </dl>
      {(result.buying.median || result.selling.median) && (
        <p className="mt-2 text-label text-app-muted">
          Median after: the pool price change in {horizon} after the news. Each median is the figure
          of one note.
        </p>
      )}
    </section>
  );
}
