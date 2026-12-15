import type { StoredTrade } from '@angler-movers/core';
import { X } from 'lucide-react';
import { FigureApiCall } from '@/components/note/figures/figure-api-call.tsx';
import { FigureTradesTable, shorten } from '@/components/note/figures/figure-trades-table.tsx';
import type { FigureDetail, FigureDetails } from '@/src/notes/view/figure-details.ts';

/** What the sheet shows of one figure: its value, the transactions that add up to it, and the call that returned it. */
export function FigureSheetBody({
  figure,
  trades,
  explorer,
  all,
  onShowAll,
  onClose,
}: {
  figure: FigureDetail;
  trades: readonly StoredTrade[];
  explorer: FigureDetails['explorer'];
  /** Whether every transaction is listed, not only the first ones. */
  all: boolean;
  onShowAll: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex max-h-[85dvh] flex-col">
      <div className="flex items-start justify-between gap-4 border-b border-app-hairline px-5 py-4">
        <div className="min-w-0">
          <h2 id="figure-sheet-title" className="text-body font-semibold">
            {figure.heading ?? figure.label}
          </h2>
          <p className="mt-1 text-section font-semibold [overflow-wrap:anywhere]">{figure.value}</p>
          {figure.heading && <p className="mt-1 text-label text-app-muted">{figure.label}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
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
                  href={`${explorer.account}${figure.receiver}`}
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
            <FigureTradesTable
              trades={trades}
              measure={figure.measure}
              all={all}
              onShowAll={onShowAll}
              explorer={explorer}
            />
          </>
        ) : (
          <p className="text-body text-app-muted">{figure.what}</p>
        )}
        <FigureApiCall figure={figure} />
      </div>
    </div>
  );
}
