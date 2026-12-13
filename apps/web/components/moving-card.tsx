import type { MovingNow, ServiceStatus } from '@angler-movers/core';
import Link from 'next/link';
import { Badge } from '@/components/badge';
import { SURFACE } from '@/components/card';
import { ChangeBadge } from '@/components/change-badge';
import { DemoBadge } from '@/components/demo-badge';
import { FigureLink } from '@/components/figure-link';
import { SplitBar } from '@/components/split-bar';
import { TokenAvatar } from '@/components/token-avatar';
import { ageOf, spanOf } from '@/src/age';
import { newPoolLead, newsNotChecked, summaryLine } from '@/src/card-states';
import { causeLabel } from '@/src/core';
import { searchText } from '@/src/format';

const NEWS_TEXT = {
  yes: 'News in the Angler feed',
  name: 'News about the name',
  no: 'No news in the Angler feed',
  'not-checked': 'News not checked',
};

type Item = NonNullable<MovingNow['change']>;

/**
 * The one line of a card, from stored figures only: "+12.4% over 1h. $236.56K traded, $22.97K liquidity."
 * A new pool leads with its age, not its change: a change since the first candle is measured from a
 * tiny opening price, so it reads as a gain of thousands of percent that nobody made.
 */
function Body({ item }: { item: MovingNow }) {
  const { move, change, volume, liquidity, created, note } = item;
  const byId = new Map<string, Item>(
    [change, volume, liquidity].flatMap((figure) => (figure ? [[figure.id, figure] as const] : [])),
  );
  const figure = (found: Item | undefined) => found && <FigureLink id={found.id} byId={byId} />;
  return (
    <p className="mt-3 text-body">
      {move.sinceOpen ? (
        newPoolLead(created && String(created.value))
      ) : (
        <>
          {figure(change)} over {move.window}
        </>
      )}
      . {volume && <>{figure(volume)} traded</>}
      {liquidity && <>, {figure(liquidity)} liquidity</>}
      {(volume || liquidity) && '.'}
      {note && (
        <>
          {' '}
          <Link href={`/notes/${note.id}`} className="font-medium underline">
            Read the note
          </Link>
        </>
      )}
    </p>
  );
}

/**
 * One move, built from the detector's figures: a header, one line of stored figures, and the link to
 * the note where the model wrote one. With `moves` the card is the newest of several moves of its
 * token. `siteDemo` is set when the whole site shows recorded data, which the header already says: a
 * card then repeats nothing. `writer` and `passIntervalSec` say what a card with no summary waits for.
 */
export function MovingCard({
  item,
  siteDemo = false,
  writer,
  passIntervalSec,
  moves,
}: {
  item: MovingNow;
  siteDemo?: boolean;
  writer?: Pick<ServiceStatus, 'state' | 'lastOkAt'>;
  passIntervalSec?: number;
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
            <span className="text-label text-app-faint">
              {item.news === 'not-checked' ? newsNotChecked(item.at) : NEWS_TEXT[item.news]}
            </span>
          ))}
        {item.demo && !siteDemo && <DemoBadge />}
        {!siteDemo && (
          <time dateTime={item.at} className="ml-auto text-label text-app-muted">
            {item.demo ? 'Recorded data' : ageOf(item.at)}
          </time>
        )}
      </div>
      <Body item={item} />
      {item.split && (
        <div className="mt-3">
          <SplitBar split={item.split} compact />
        </div>
      )}
      {!note && writer && passIntervalSec !== undefined && (
        <p className="mt-1 text-label text-app-muted">{summaryLine(writer, passIntervalSec)}</p>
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
