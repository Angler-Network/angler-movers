import type { MovingNow } from '@angler-movers/core';
import Link from 'next/link';
import { Badge } from '@/components/badge';
import { SURFACE } from '@/components/card';
import { ChangeBadge } from '@/components/change-badge';
import { DemoBadge } from '@/components/demo-badge';
import { FigureLink } from '@/components/figure-link';
import { TokenAvatar } from '@/components/token-avatar';
import { ageOf, spanOf } from '@/src/age';
import { causeLabel, POOL_LIQUIDITY_NAME, poolVolumeName } from '@/src/core';
import { searchText } from '@/src/format';

const NEWS_TEXT = {
  yes: 'News in the Angler feed',
  name: 'News about the name',
  no: 'No news in the Angler feed',
  'not-checked': 'News not checked',
};

function Figure({ label, item }: { label: string; item: MovingNow['volume'] }) {
  if (!item) return null;
  return (
    <div>
      <dt className="text-label uppercase tracking-wide text-app-faint">{label}</dt>
      <dd className="mt-0.5 text-body">
        <FigureLink id={item.id} byId={new Map([[item.id, item]])} />
      </dd>
    </div>
  );
}

/**
 * One move, built from the detector's figures. The paragraph is the model's, when it wrote one.
 * With `moves` the card is the newest of several moves of its token. `siteDemo` is set when the whole site shows recorded data, which the header already says: a card
 * then repeats nothing. `writerPaused` is set when the note writer is down: a card without a note says so.
 */
export function MovingCard({
  item,
  siteDemo = false,
  writerPaused = false,
  moves,
}: {
  item: MovingNow;
  siteDemo?: boolean;
  writerPaused?: boolean;
  /** The token had more moves in the list than this card, its newest: the card says how many and links to the page that holds them. */
  moves?: { count: number; since: string };
}) {
  const { move, note } = item;
  return (
    <li
      data-mint={move.token.mint}
      data-search={searchText(move.token)}
      className={`${SURFACE} px-card-x py-card-y`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <TokenAvatar symbol={move.token.symbol} image={move.token.image} />
        <span className="text-title font-semibold">{move.token.symbol}</span>
        <span className="truncate text-body text-app-muted">{move.token.name}</span>
        {move.sinceOpen ? (
          <Badge
            tone="muted"
            title="The pool is new: a change since its first candle says only that it opened at a tiny price."
          >
            New pool
            {item.created && `, created ${ageOf(String(item.created.value))}`}
          </Badge>
        ) : (
          <ChangeBadge move={move} />
        )}
        <Badge>{causeLabel(item.cause)}</Badge>
        {item.cause !== 'news' &&
          (item.news === 'yes' || item.news === 'name' ? (
            <Badge>{NEWS_TEXT[item.news]}</Badge>
          ) : (
            <span className="text-label text-app-faint">{NEWS_TEXT[item.news]}</span>
          ))}
        {item.demo && !siteDemo && <DemoBadge />}
        {!siteDemo && (
          <time dateTime={item.at} className="ml-auto text-label text-app-muted">
            {item.demo ? 'Recorded data' : ageOf(item.at)}
          </time>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
        <Figure label={poolVolumeName(move.window)} item={item.volume} />
        <Figure label={POOL_LIQUIDITY_NAME} item={item.liquidity} />
      </dl>
      {note ? (
        <p className="mt-3 text-body leading-relaxed">
          {note.paragraph ?? note.headline}{' '}
          <Link href={`/notes/${note.id}`} className="font-medium underline">
            Read the note
          </Link>
        </p>
      ) : (
        // A paused writer is said once, in the status strip: a card says nothing more of it.
        !writerPaused && <p className="mt-3 text-body text-app-muted">Summary pending</p>
      )}
      {moves && moves.count > 1 && (
        <p className="mt-3 text-body text-app-muted">
          {moves.count} moves{!item.demo && ` in ${spanOf(moves.since)}`}.{' '}
          <Link href={`/token/${move.token.mint}`} className="font-medium underline">
            All moves of {move.token.symbol}
          </Link>
        </p>
      )}
    </li>
  );
}
