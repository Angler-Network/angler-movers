'use client';

import { ExternalLink, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CopyButton } from '@/components/ui/copy-button.tsx';
import type { FigureDetails } from '@/src/notes/view/figure-details.ts';

const TIME_START = 11;
const TIME_END = 19;
const USD_FRACTION = 2;
const ADDRESS_EDGE = 4;
const SHORT_MIN = 12;
/** The transactions a sheet lists before the rest fold under "and N more". */
const ROWS_SHOWN = 20;

const usd = (value: number) =>
  `$${value.toLocaleString('en-US', { minimumFractionDigits: USD_FRACTION, maximumFractionDigits: USD_FRACTION })}`;
const shorten = (text: string) =>
  text.length > SHORT_MIN ? `${text.slice(0, ADDRESS_EDGE)}…${text.slice(-ADDRESS_EDGE)}` : text;
const clock = (at: number) => new Date(at).toISOString().slice(TIME_START, TIME_END);
const noun = (count: number, word: string) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? word : `${word}s`}`;

/**
 * One sheet for every figure of a page. A click on a figure that carries `data-figure` opens it: the
 * value, the transactions that add up to it, their sum, and the API call that returned the data,
 * without the key. A figure the page has no detail for keeps its link to the source.
 */
export function FigureSheet({ details }: { details: FigureDetails }) {
  const [open, setOpen] = useState<string | undefined>();
  const [all, setAll] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[data-figure]') : null;
      const id = link instanceof HTMLElement ? link.dataset.figure : undefined;
      if (!id || !details.figures[id]) return;
      event.preventDefault();
      setOpen(id);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [details]);

  useEffect(() => {
    setAll(false);
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  const figure = open ? details.figures[open] : undefined;
  const trades = (figure?.set ? (details.sets[figure.set] ?? []) : []).flatMap((index) => {
    const trade = details.trades[index];
    return trade ? [trade] : [];
  });
  const sum = trades.reduce((total, trade) => total + trade.usd, 0);
  const wallets = new Set(trades.flatMap((trade) => (trade.wallet ? [trade.wallet] : []))).size;
  const total =
    figure?.measure === 'wallets'
      ? `${noun(wallets, 'distinct wallet')} in ${noun(trades.length, 'transaction')}`
      : `Sum of ${noun(trades.length, 'transaction')}`;
  const listed = all ? trades : trades.slice(0, ROWS_SHOWN);
  const hidden = trades.length - listed.length;

  return (
    // A dialog closes on Escape by itself; a click on the backdrop is the pointer's way to the same end.
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape is handled by the dialog element
    <dialog
      ref={dialog}
      onClick={(event) => event.target === dialog.current && dialog.current?.close()}
      onClose={() => setOpen(undefined)}
      aria-labelledby="figure-sheet-title"
      className="m-0 mt-auto max-h-[85dvh] w-full max-w-none overflow-hidden rounded-t-2xl border border-app-hairline-strong bg-app-card p-0 text-app-ink backdrop:bg-black/60 sm:m-auto sm:max-w-xl sm:rounded-2xl"
    >
      {figure && (
        <div className="flex max-h-[85dvh] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-app-hairline px-5 py-4">
            <div className="min-w-0">
              <h2 id="figure-sheet-title" className="text-body font-semibold">
                {figure.heading ?? figure.label}
              </h2>
              <p className="mt-1 text-section font-semibold [overflow-wrap:anywhere]">
                {figure.value}
              </p>
              {figure.heading && <p className="mt-1 text-label text-app-muted">{figure.label}</p>}
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="Close"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-app-muted hover:text-app-ink"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4">
            {trades.length > 0 ? (
              <>
                {figure.receiver && (
                  <p className="mb-2 text-label text-app-muted">
                    These are the trades of the signer. The wallet that received the token is{' '}
                    <a
                      href={`${details.explorer.account}${figure.receiver}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono underline"
                      title={figure.receiver}
                    >
                      {shorten(figure.receiver)}
                    </a>
                    .
                  </p>
                )}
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
                        <td className="py-1.5 pr-2 tabular-nums text-app-muted">
                          {clock(trade.at)}
                        </td>
                        <td
                          className={`py-1.5 pr-2 ${trade.kind === 'buy' ? 'text-app-up' : 'text-app-down'}`}
                        >
                          {trade.kind}
                        </td>
                        <td className="py-1.5 pr-2 font-mono">
                          {trade.wallet ? (
                            <a
                              href={`${details.explorer.account}${trade.wallet}`}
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
                        <td className="py-1.5 pr-2 text-right font-semibold tabular-nums">
                          {usd(trade.usd)}
                        </td>
                        <td className="py-1.5">
                          <a
                            href={`${details.explorer.tx}${trade.tx}`}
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
                            onClick={() => setAll(true)}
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
                        {figure.measure === 'usd' ? usd(sum) : ''}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </>
            ) : (
              <p className="text-body text-app-muted">{figure.what}</p>
            )}
            <h3 className="mt-5 text-label text-app-muted">API call</h3>
            <div className="mt-1 flex items-start gap-2 rounded-inset bg-app-chip py-1 pl-3 pr-1">
              <code className="min-w-0 flex-1 py-1.5 font-mono text-label text-app-muted [overflow-wrap:anywhere]">
                GET {figure.endpoint}
              </code>
              <CopyButton value={`GET ${figure.endpoint}`} label="Copy the API call" />
            </div>
            <p className="mt-1 text-label text-app-faint">
              Read {figure.read}. The key is not shown.
            </p>
            <a
              href={figure.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-body underline"
            >
              Open the source page
              <ExternalLink className="size-4" aria-hidden />
            </a>
          </div>
        </div>
      )}
    </dialog>
  );
}
