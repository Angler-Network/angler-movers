import type { Config, ResultGroup, WhoKnewNote } from '@angler-movers/core';
import Link from 'next/link';
import {
  changeDirection,
  formatCount,
  horizonWords,
  plural,
  rankNotes,
  rankRules,
  resultAcross,
  resultRange,
  signedPct,
} from '@/src/core.ts';
import { TONE } from '@/src/lib/format/format.ts';
import { type Show, viewHref } from '@/src/who-knew/who-knew-view.ts';

/**
 * One count of notes, its label and figure on one line. The whole tile opens the list of the notes it
 * counts; the tile of the list shown now is marked and not linked again.
 */
function Tile({
  label,
  count,
  show,
  current,
}: {
  label: string;
  count: number;
  show: Show;
  current: Show;
}) {
  const body = (
    <>
      <span className="text-title font-semibold leading-tight tabular-nums">
        {formatCount(count)}
      </span>
      <span className="text-label leading-tight text-app-muted">{label}</span>
    </>
  );
  const box = 'flex min-h-11 flex-col justify-center rounded-inset border px-3 py-1.5';
  return (
    <li>
      {show === current ? (
        <p aria-current="true" className={`${box} border-app-accent`}>
          {body}
        </p>
      ) : (
        <Link
          href={viewHref({ order: 'strongest', show })}
          className={`${box} border-app-hairline hover:border-app-hairline-strong`}
        >
          {body}
        </Link>
      )}
    </li>
  );
}

/** A count inside the sentence of a narrow screen: the same link as its tile. */
function Inline({ count, show, current }: { count: number; show: Show; current: Show }) {
  return show === current ? (
    <strong aria-current="true" className="tabular-nums">
      {formatCount(count)}
    </strong>
  ) : (
    <Link
      href={viewHref({ order: 'strongest', show })}
      className="font-semibold tabular-nums underline"
    >
      {formatCount(count)}
    </Link>
  );
}

/** The median after one unusual group: the stored figure of one note, linked to that figure on the note. */
function Median({ name, group }: { name: string; group: ResultGroup }) {
  if (!group.median) return null;
  const { changePct, noteId } = group.median;
  return (
    <>
      {/* The fragment keeps this link apart from the card of the same note on the page. */}
      <Link
        href={`/who-knew/${noteId}#price-after`}
        className={`font-semibold tabular-nums underline ${TONE[changeDirection(changePct)]}`}
      >
        {signedPct(changePct)}
      </Link>{' '}
      after {name}
    </>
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
  const { buying, selling } = result;
  return (
    <section
      aria-labelledby="whoknew-result"
      className={`surface-card rounded-2xl px-card-x py-2.5 ${className}`}
    >
      <h2 id="whoknew-result" className="hidden text-body sm:block">
        <span className="font-semibold">
          {current === 'all' ? (
            `${formatCount(result.notes)} ${plural(result.notes, 'news item')}`
          ) : (
            <Link href={viewHref({ order: 'newest', show: 'all' })} className="underline">
              {formatCount(result.notes)} {plural(result.notes, 'news item')}
            </Link>
          )}
        </span>{' '}
        <span className="text-app-muted">
          with a note, published {range}. The trades before each:
        </span>
      </h2>
      <p className="text-body sm:hidden">
        <span className="font-semibold">
          {formatCount(result.notes)} {plural(result.notes, 'news item')}, {range}:
        </span>{' '}
        unusual buying <Inline count={buying.count} show="buying" current={current} />, unusual
        selling <Inline count={selling.count} show="selling" current={current} />, nothing unusual{' '}
        <Inline count={result.nothing} show="nothing" current={current} />, too little data{' '}
        <Inline count={result.unrated} show="unrated" current={current} />.
      </p>
      <ul className="mt-2 hidden grid-cols-4 gap-2 sm:grid">
        <Tile label="Unusual buying" count={result.buying.count} show="buying" current={current} />
        <Tile
          label="Unusual selling"
          count={result.selling.count}
          show="selling"
          current={current}
        />
        <Tile label="Nothing unusual" count={result.nothing} show="nothing" current={current} />
        <Tile label="Too little data" count={result.unrated} show="unrated" current={current} />
      </ul>
      {(buying.median || selling.median) && (
        <p className="mt-1 text-label text-app-muted sm:mt-2">
          Median price change in {horizon} after: <Median name="buying" group={buying} />
          {buying.median && selling.median && ', '}
          <Median name="selling" group={selling} />
          <span className="hidden sm:inline">, each the figure of one note</span>.
        </p>
      )}
    </section>
  );
}
