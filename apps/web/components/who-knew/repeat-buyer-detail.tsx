import type { RepeatBuyer, WalletLine } from '@angler-movers/core';
import Link from 'next/link';
import { EnglishSummary, LanguageTag } from '@/components/note/sources/news-language.tsx';
import { NewsHeadline, OriginalTitle } from '@/components/note/sources/news-title.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { RelativeTime } from '@/components/ui/relative-time.tsx';
import { marketTable as M } from '@/components/ui/table/market-table.ts';
import {
  amountQualifier,
  EARLIER_NOTE,
  eventTitles,
  formatAddress,
  formatCount,
  formatPeriod,
  formatUsd,
  hasNoPnlRecord,
  newsTitles,
  plural,
  pnlText,
  SHARED_TX_LIMITS,
  sharedText,
  signedPct,
  soldText,
  windowText,
} from '@/src/core.ts';
import {
  botReason,
  NO_PNL_RECORD,
  noProfileReason,
  type PnlRules,
  percent,
  sharedBoxId,
  signed,
  walletSentence,
  wholeWallet,
} from '@/src/follow/wallet-profile.ts';
import { sentenceCase } from '@/src/lib/format/format.ts';

/** The wallet column of a wide table: the tokens and the realized profit, short. The figure links to its source. */
export function WalletProfile({
  line,
  bought,
  rules,
}: {
  line: WalletLine | undefined;
  bought: number;
  rules: PnlRules;
}) {
  const pnl = line && pnlText(line, bought, rules);
  if (!line || !pnl) {
    const reason = noProfileReason(line);
    return (
      <span className={M.missing} title={reason}>
        —<span className="sr-only">{reason}</span>
      </span>
    );
  }
  return (
    <span title={walletSentence(line, bought, rules)}>
      {formatCount(pnl.tokens)} {plural(pnl.tokens, 'token')} ·{' '}
      <ExternalAnchor href={line.source.url} className="font-semibold underline">
        {signed(pnl.realizedUsd)}
      </ExternalAnchor>{' '}
      realized
    </span>
  );
}

/** What CoinGecko says about the wallet: one sentence, each figure a link to its source, and the reason for a tag. Nothing when the line was not read. */
export function CoingeckoLine({
  line,
  bought,
  rules,
}: {
  line: WalletLine;
  bought: number;
  rules: PnlRules;
}) {
  const { source, topTraderOf } = line;
  const pnl = pnlText(line, bought, rules);
  const reason = botReason(line, bought, rules);
  const figure = (usd: number) => (
    <ExternalAnchor href={source.url} className="font-semibold underline">
      {signed(usd)}
    </ExternalAnchor>
  );
  return (
    <div className="space-y-1 text-body text-app-muted [overflow-wrap:anywhere]">
      {hasNoPnlRecord(line) && <p>{NO_PNL_RECORD}</p>}
      {pnl && (
        <p>
          {wholeWallet(line)}: {formatCount(pnl.tokens)} {plural(pnl.tokens, 'token')}, realized PnL{' '}
          {figure(pnl.realizedUsd)}
          {pnl.stableShare !== undefined && ` (${percent(pnl.stableShare)} stablecoin)`}, unrealized
          PnL {figure(pnl.unrealizedUsd)}.
        </p>
      )}
      {reason && <p>Likely bot: {reason}. A hint, not a finding.</p>}
      {topTraderOf.length > 0 && (
        <p>
          {topTraderOf.map((trader) => (
            <span key={trader.mint}>
              Top trader of{' '}
              <ExternalAnchor href={trader.source.url} className="font-semibold underline">
                {trader.symbol}
              </ExternalAnchor>
              , number {trader.rank} in the list.{' '}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

/** The transactions that are the evidence under more than one headline of the wallet, each a link to its page. */
function SharedTransactions({ buyer }: { buyer: RepeatBuyer }) {
  if (buyer.shared.length === 0) return null;
  return (
    // The scroll margin keeps the box clear of the sticky column headers when the flag jumps to it.
    <div
      id={sharedBoxId(buyer.wallet)}
      className="mb-2 scroll-mt-16 rounded-control bg-app-warn/10 px-3 py-2 text-body [overflow-wrap:anywhere]"
    >
      <p className="font-semibold">{sharedText(buyer.shared)}</p>
      <ul>
        {buyer.shared.map((group) => (
          <li key={group.tx}>
            <Link href={`/who-knew/tx/${group.tx}`} className="font-mono underline">
              {formatAddress(group.tx)}
            </Link>{' '}
            ({formatUsd(group.txUsd)}) is the largest purchase before {group.noteIds.length}{' '}
            headlines.
          </li>
        ))}
      </ul>
      <p className="mt-1 text-app-muted">{SHARED_TX_LIMITS}</p>
    </div>
  );
}

export function Events({ buyer }: { buyer: RepeatBuyer }) {
  const shared = new Map(buyer.shared.map((group) => [group.tx, group]));
  return (
    <>
      <SharedTransactions buyer={buyer} />
      <ul className="divide-y divide-app-hairline">
        {buyer.events.map((event) => (
          <li key={event.noteId} className="py-2.5 text-body [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold">{event.symbol}</span>
              <ExternalAnchor href={event.newsUrl} className="underline">
                <NewsHeadline titles={newsTitles(eventTitles(event))} />
              </ExternalAnchor>
              <LanguageTag language={event.newsLanguage} />
            </div>
            <OriginalTitle titles={newsTitles(eventTitles(event))} />
            <EnglishSummary summary={event.newsSummary} />
            <p className="mt-0.5 text-app-muted">
              <RelativeTime iso={event.publishedAt} />. Bought{' '}
              <Link href={`/who-knew/${event.noteId}`} className="font-semibold underline">
                {formatUsd(event.usd)}
              </Link>
              {amountQualifier(event)}. Largest transaction {formatUsd(event.txUsd)},{' '}
              <ExternalAnchor href={event.txUrl} className="underline">
                {formatAddress(event.tx)}
              </ExternalAnchor>
              {shared.has(event.tx) && (
                <>
                  {' '}
                  (
                  <Link href={`/who-knew/tx/${event.tx}`} className="underline">
                    shared with {(shared.get(event.tx)?.noteIds.length ?? 1) - 1} other{' '}
                    {plural((shared.get(event.tx)?.noteIds.length ?? 1) - 1, 'headline')}
                  </Link>
                  )
                </>
              )}
              . {sentenceCase(soldText(event))}.
            </p>
            <p className="text-app-muted">
              {event.priceAfterPct !== undefined && (
                <>Price in the hour after: {signedPct(event.priceAfterPct)}. </>
              )}
              Window {formatPeriod(event.window)}: {windowText(event.covered)}.{' '}
              {event.earlier && <>{sentenceCase(EARLIER_NOTE)}. </>}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
