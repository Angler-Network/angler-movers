import type { RepeatBuyer, WalletLine } from '@angler-movers/core';
import Link from 'next/link';
import { ExternalAnchor } from '@/components/external-link';
import { EnglishSummary, LanguageTag } from '@/components/news-language';
import { NewsHeadline, OriginalTitle } from '@/components/news-title';
import { RelativeTime } from '@/components/relative-time';
import { marketTable as M } from '@/components/ui/market-table';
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
  soldText,
  windowText,
} from '@/src/core';
import {
  botReason,
  NO_PNL_RECORD,
  noProfileReason,
  type PnlRules,
  percent,
  signed,
  walletSentence,
  wholeWallet,
} from '@/src/wallet-profile';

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

export function Events({ buyer }: { buyer: RepeatBuyer }) {
  return (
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
            . <span className="inline-block first-letter:uppercase">{soldText(event)}</span>.
          </p>
          <p className="text-app-muted">
            Window {formatPeriod(event.window)}: {windowText(event.covered)}.{' '}
            {event.earlier && (
              <span className="inline-block first-letter:uppercase">{EARLIER_NOTE}. </span>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
