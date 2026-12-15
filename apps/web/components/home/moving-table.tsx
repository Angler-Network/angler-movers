import type { MovingNow } from '@angler-movers/core';
import Link from 'next/link';
import { FigureLink } from '@/components/note/figures/figure-link.tsx';
import { AttributionLine } from '@/components/note/sources/attribution-line.tsx';
import { WrittenBy } from '@/components/note/text/written-by.tsx';
import { Badge } from '@/components/ui/badge/badge.tsx';
import { marketTable as t } from '@/components/ui/table/market-table.ts';
import { Sparkline } from '@/components/ui/table/sparkline.tsx';
import { TokenAvatar } from '@/components/ui/token/token-avatar.tsx';
import {
  causeLabel,
  changeDirection,
  formatCount,
  formatPrice,
  formatUsd,
  signedPct,
} from '@/src/core.ts';
import { ageOf, spanOf } from '@/src/lib/format/age.ts';
import { searchText, TONE } from '@/src/lib/format/format.ts';
import type { TokenMarket } from '@/src/markets/markets.ts';
import { type MovingTab, storedDayVolume, TABS, tabHref } from '@/src/markets/moving-tabs.ts';
import type { Attribution } from '@/src/notes/view/attribution.ts';
import { newPoolLead } from '@/src/notes/view/card-states.ts';

type Figure = NonNullable<MovingNow['change']>;

export interface MovingRow {
  item: MovingNow;
  /** How many moves the token had in the list, and since when: the row is its newest. */
  count: number;
  since: string;
}

const NONE = (
  <span className={t.missing}>
    —<span className="sr-only">not read</span>
  </span>
);

function Row({
  row,
  market,
  siteDemo,
}: {
  row: MovingRow;
  market: TokenMarket | undefined;
  siteDemo: boolean;
}) {
  const { item, count, since } = row;
  const { move, change, volume, liquidity, created, note } = item;
  const byId = new Map<string, Figure>(
    [change, volume, liquidity].flatMap((figure) => (figure ? [[figure.id, figure] as const] : [])),
  );
  const day = market?.change24h;
  return (
    <tr data-mint={move.token.mint} data-search={searchText(move.token)} className={t.row}>
      <td className={t.tdLeft}>
        <span className="inline-flex items-center gap-2">
          <TokenAvatar symbol={move.token.symbol} image={move.token.image} />
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="font-semibold text-app-ink">{move.token.symbol}</span>
            <span className="max-w-[140px] truncate text-[11px] text-app-faint">
              {move.token.name}
            </span>
          </span>
        </span>
      </td>
      <td className={`${t.td} text-app-ink`}>
        {market?.price !== undefined ? formatPrice(market.price) : NONE}
      </td>
      <td className={`${t.td} hidden sm:table-cell`}>
        {market?.young ? (
          <span className={t.missing} title="The pool opened less than 24 h ago">
            —<span className="sr-only">the pool opened less than 24 h ago</span>
          </span>
        ) : day === undefined ? (
          NONE
        ) : (
          <span className={TONE[changeDirection(day)]}>{signedPct(day)}</span>
        )}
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
            <span className={TONE[changeDirection(move.changePct)]}>
              <FigureLink id={change?.id} byId={byId} />
            </span>
            <span className="text-[11px] text-app-faint">
              over {move.window},{' '}
              {siteDemo || item.demo ? 'recorded' : `found ${spanOf(item.at)} ago`}
            </span>
          </span>
        )}
      </td>
      <td className={`${t.td} ${t.muted} hidden md:table-cell`}>
        {market?.volume24h !== undefined ? (
          formatUsd(market.volume24h)
        ) : (
          <FigureLink id={storedDayVolume(item)?.id} byId={byId} />
        )}
      </td>
      <td className={`${t.td} hidden md:table-cell`}>
        {market?.spark ? (
          <Sparkline points={market.spark} label={`${move.token.symbol}, 7 days of the top pool`} />
        ) : (
          NONE
        )}
      </td>
      <td className={`${t.td} hidden 2xl:table-cell`}>
        <span className="inline-flex flex-col items-end gap-0.5 leading-tight">
          <Badge>{causeLabel(item.cause)}</Badge>
          <span className="text-[11px] text-app-faint">
            {siteDemo || item.demo ? 'Recorded' : ageOf(item.at)}
            {count > 1 && (
              <>
                {' · '}
                <Link
                  href={`/token/${move.token.mint}`}
                  className="underline-offset-2 hover:underline"
                >
                  {formatCount(count)} moves{!item.demo && ` in ${spanOf(since)}`}
                </Link>
              </>
            )}
          </span>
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
 * The tokens moving now, as the markets table of Angler Trade: tabs that order the rows, one row per
 * token with its live price, 24 h change, the move the agent found, volume and a 7 d line, and the
 * note one press away. The move is a stored figure with its source; the market columns are read live.
 */
export function MovingTable({
  rows,
  markets,
  siteDemo,
  subtitle,
  tab,
  attribution,
}: {
  rows: readonly MovingRow[];
  markets: ReadonlyMap<string, TokenMarket>;
  siteDemo: boolean;
  subtitle: string;
  /** The tab the rows are ordered by; without it the table shows no tabs. */
  tab?: MovingTab | undefined;
  /** The market columns are CoinGecko data: the line sits in the header, by the data. */
  attribution: Attribution;
}) {
  return (
    <section aria-labelledby="moving-now" className={t.frame}>
      <div className={t.header}>
        <h2 id="moving-now" className={t.title}>
          Moving now
        </h2>
        <p className={t.subtitle}>{subtitle}</p>
        <AttributionLine text={attribution.text} url={attribution.url} className="sm:ml-auto" />
        <WrittenBy kind="move" className="basis-full" />
      </div>
      {tab && (
        <nav
          aria-label="Order the moves"
          className="flex gap-1 overflow-x-auto border-b border-app-hairline px-3"
        >
          {TABS.map(({ key, label }) => (
            <Link
              key={key}
              href={tabHref(key)}
              aria-current={key === tab ? 'true' : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center px-2.5 text-[13px] font-medium transition-colors ${
                key === tab ? 'accent-tab' : 'text-app-muted hover:text-app-ink'
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>
      )}
      <div className={t.scroll}>
        <table className={t.table}>
          <thead className={t.head}>
            <tr>
              <th scope="col" className={t.thLeft}>
                Asset
              </th>
              <th scope="col" className={t.th}>
                Price
              </th>
              <th scope="col" className={`${t.th} hidden sm:table-cell`}>
                <span title="The change of the token's price over the last 24 hours, read now">
                  24h now
                </span>
              </th>
              <th scope="col" className={t.th}>
                <span title="The move the agent found, over its window, when it found it">
                  Move found
                </span>
              </th>
              <th scope="col" className={`${t.th} hidden md:table-cell`}>
                24h vol
              </th>
              <th scope="col" className={`${t.th} hidden md:table-cell`}>
                7d
              </th>
              <th scope="col" className={`${t.th} hidden 2xl:table-cell`}>
                Cause
              </th>
              <th scope="col" className={t.th}>
                <span className="sr-only">Note</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <Row
                key={row.item.id}
                row={row}
                market={markets.get(row.item.move.token.mint)}
                siteDemo={siteDemo}
              />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
