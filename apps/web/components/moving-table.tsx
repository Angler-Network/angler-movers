import type { MovingNow } from '@angler-movers/core';
import Link from 'next/link';
import { Badge } from '@/components/badge';
import { FigureLink } from '@/components/figure-link';
import { TokenAvatar } from '@/components/token-avatar';
import { marketTable as t } from '@/components/ui/market-table';
import { ageOf, spanOf } from '@/src/age';
import { newPoolLead } from '@/src/card-states';
import { causeLabel } from '@/src/core';
import { searchText } from '@/src/format';

const NEWS_TEXT = {
  yes: 'In the Angler feed',
  name: 'About the name',
  no: 'None in the feed',
  'not-checked': 'Not checked',
} as const;

type Figure = NonNullable<MovingNow['change']>;

export interface MovingRow {
  item: MovingNow;
  /** How many moves the token had in the list, and since when: the row is its newest. */
  count: number;
  since: string;
}

function Row({ row, siteDemo }: { row: MovingRow; siteDemo: boolean }) {
  const { item, count, since } = row;
  const { move, change, volume, liquidity, created, note } = item;
  const byId = new Map<string, Figure>(
    [change, volume, liquidity].flatMap((figure) => (figure ? [[figure.id, figure] as const] : [])),
  );
  const up = move.changePct >= 0;
  return (
    <tr data-mint={move.token.mint} data-search={searchText(move.token)} className={t.row}>
      <td className={t.tdLeft}>
        <span className="inline-flex items-center gap-2">
          <TokenAvatar symbol={move.token.symbol} image={move.token.image} />
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="font-semibold text-app-ink">{move.token.symbol}</span>
            <span className="max-w-[160px] truncate text-[11px] text-app-faint">
              {move.token.name}
            </span>
          </span>
        </span>
      </td>
      <td className={t.td}>
        {move.sinceOpen ? (
          <span className="inline-flex flex-col items-end leading-tight">
            <span className="font-semibold text-app-ink">New pool</span>
            <span className="text-[11px] text-app-faint">
              {newPoolLead(created && String(created.value))}
            </span>
          </span>
        ) : (
          <span className="inline-flex flex-col items-end leading-tight">
            <span className={up ? 'text-app-up' : 'text-app-down'}>
              <FigureLink id={change?.id} byId={byId} />
            </span>
            <span className="text-[11px] text-app-faint">over {move.window}</span>
          </span>
        )}
      </td>
      <td className={`${t.td} ${t.muted} hidden sm:table-cell`}>
        <FigureLink id={volume?.id} byId={byId} />
      </td>
      <td className={`${t.td} ${t.muted} hidden md:table-cell`}>
        <FigureLink id={liquidity?.id} byId={byId} />
      </td>
      <td className={`${t.td} hidden lg:table-cell`}>
        <span className="inline-flex flex-col items-end gap-0.5 leading-tight">
          <Badge>{causeLabel(item.cause)}</Badge>
          <span className="text-[11px] text-app-faint">{NEWS_TEXT[item.news]}</span>
        </span>
      </td>
      <td className={`${t.td} ${t.muted} hidden sm:table-cell`}>
        <span className="inline-flex flex-col items-end leading-tight">
          <span>{siteDemo || item.demo ? 'Recorded' : ageOf(item.at)}</span>
          {count > 1 && (
            <Link
              href={`/token/${move.token.mint}`}
              className="text-[11px] text-app-faint underline-offset-2 hover:underline"
            >
              {count} moves{!item.demo && ` in ${spanOf(since)}`}
            </Link>
          )}
        </span>
      </td>
      <td className={t.td}>
        {note ? (
          <Link
            href={`/notes/${note.id}`}
            aria-label={`Read the note on ${move.token.symbol}`}
            className="inline-flex h-7 items-center rounded-md border border-app-hairline-strong px-3 text-[12px] font-semibold text-app-ink transition-colors hover:border-app-accent hover:bg-app-accent hover:text-app-on-accent"
          >
            Note
          </Link>
        ) : (
          <span className={t.missing}>
            —<span className="sr-only">no note yet</span>
          </span>
        )}
      </td>
    </tr>
  );
}

/**
 * The tokens moving now, as the markets table of Angler Trade: one row per token, its newest move, each figure a
 * link to its source, and the note one press away.
 */
export function MovingTable({
  rows,
  siteDemo,
  subtitle,
}: {
  rows: readonly MovingRow[];
  siteDemo: boolean;
  subtitle: string;
}) {
  return (
    <section aria-labelledby="moving-now" className={t.frame}>
      <div className={t.header}>
        <h2 id="moving-now" className={t.title}>
          Moving now
        </h2>
        <p className={t.subtitle}>{subtitle}</p>
      </div>
      <div className={t.scroll}>
        <table className={t.table}>
          <thead className={t.head}>
            <tr>
              <th scope="col" className={t.thLeft}>
                Token
              </th>
              <th scope="col" className={t.th}>
                Change
              </th>
              <th scope="col" className={`${t.th} hidden sm:table-cell`}>
                Traded
              </th>
              <th scope="col" className={`${t.th} hidden md:table-cell`}>
                Liquidity
              </th>
              <th scope="col" className={`${t.th} hidden lg:table-cell`}>
                Cause and news
              </th>
              <th scope="col" className={`${t.th} hidden sm:table-cell`}>
                Seen
              </th>
              <th scope="col" className={t.th}>
                <span className="sr-only">Note</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <Row key={row.item.id} row={row} siteDemo={siteDemo} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
