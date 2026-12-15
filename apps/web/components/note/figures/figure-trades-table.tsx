import type { StoredTrade } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import type { Measure } from '@/src/notes/view/figure-details.ts';

const TIME_START = 11;
const TIME_END = 19;
const USD_FRACTION = 2;
const ADDRESS_EDGE = 4;
const SHORT_MIN = 12;
/** The transactions a sheet lists before the rest fold under "and N more". */
const ROWS_SHOWN = 20;

const usd = (value: number) =>
  `$${value.toLocaleString('en-US', { minimumFractionDigits: USD_FRACTION, maximumFractionDigits: USD_FRACTION })}`;
export const shorten = (text: string) =>
  text.length > SHORT_MIN ? `${text.slice(0, ADDRESS_EDGE)}…${text.slice(-ADDRESS_EDGE)}` : text;
const clock = (at: number) => new Date(at).toISOString().slice(TIME_START, TIME_END);
const noun = (count: number, word: string) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? word : `${word}s`}`;

/** The transactions that add up to a figure, each linked to the explorer, and under them their sum or their count of wallets. */
export function FigureTradesTable({
  trades,
  measure,
  all,
  onShowAll,
  explorer,
}: {
  trades: readonly StoredTrade[];
  measure: Measure | undefined;
  /** Whether every transaction is listed, not only the first ones. */
  all: boolean;
  onShowAll: () => void;
  explorer: { tx: string; account: string };
}) {
  const sum = trades.reduce((total, trade) => total + trade.usd, 0);
  const wallets = new Set(trades.flatMap((trade) => (trade.wallet ? [trade.wallet] : []))).size;
  const total =
    measure === 'wallets'
      ? `${noun(wallets, 'distinct wallet')} in ${noun(trades.length, 'transaction')}`
      : `Sum of ${noun(trades.length, 'transaction')}`;
  const listed = all ? trades : trades.slice(0, ROWS_SHOWN);
  const hidden = trades.length - listed.length;

  return (
    <table className="w-full text-left text-label">
      <thead className="text-app-faint">
        <tr>
          <th scope="col" className="py-1 pr-2 font-normal">
            Time
          </th>
          <th scope="col" className="py-1 pr-2 font-normal">
            Side
          </th>
          <th scope="col" className="py-1 pr-2 font-normal">
            Wallet
          </th>
          <th scope="col" className="py-1 pr-2 text-right font-normal">
            USD
          </th>
          <th scope="col" className="py-1 font-normal">
            <span className="sr-only">Transaction in the explorer</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-app-hairline">
        {listed.map((trade, index) => (
          // The list is fixed for as long as the sheet shows it, and two equal swaps can share a transaction.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          <tr key={index}>
            <td className="py-1.5 pr-2 tabular-nums text-app-muted">{clock(trade.at)}</td>
            <td className={`py-1.5 pr-2 ${trade.kind === 'buy' ? 'text-app-up' : 'text-app-down'}`}>
              {trade.kind}
            </td>
            <td className="py-1.5 pr-2 font-mono">
              {trade.wallet ? (
                <a
                  href={`${explorer.account}${trade.wallet}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline"
                  title={trade.wallet}
                >
                  {shorten(trade.wallet)}
                </a>
              ) : (
                <span className="text-app-faint">—</span>
              )}
            </td>
            <td className="py-1.5 pr-2 text-right font-semibold tabular-nums">{usd(trade.usd)}</td>
            <td className="py-1.5">
              <a
                href={`${explorer.tx}${trade.tx}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open transaction ${shorten(trade.tx)} in the explorer, new tab`}
                className="inline-flex size-11 items-center justify-center text-app-muted hover:text-app-ink sm:size-8"
              >
                <ExternalLink className="size-4" aria-hidden />
              </a>
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot className="border-t border-app-hairline-strong text-body font-semibold">
        {hidden > 0 && (
          <tr>
            <td colSpan={5} className="py-1">
              <button
                type="button"
                onClick={onShowAll}
                aria-expanded={all}
                className="min-h-11 text-body font-normal text-app-muted underline hover:text-app-ink"
              >
                and {hidden} more
              </button>
            </td>
          </tr>
        )}
        <tr>
          <th scope="row" colSpan={3} className="py-1.5 pr-2 text-left font-semibold">
            {total}
          </th>
          <td className="py-1.5 pr-2 text-right tabular-nums">
            {measure === 'usd' ? usd(sum) : ''}
          </td>
          <td />
        </tr>
      </tfoot>
    </table>
  );
}
