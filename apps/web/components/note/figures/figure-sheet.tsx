'use client';

import { ExternalLink, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FigureTradesTable, shorten } from '@/components/note/figures/figure-trades-table.tsx';
import { CopyButton } from '@/components/ui/copy-button.tsx';
import type { FigureDetails } from '@/src/notes/view/figure-details.ts';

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
                <FigureTradesTable
                  trades={trades}
                  measure={figure.measure}
                  all={all}
                  onShowAll={() => setAll(true)}
                  explorer={details.explorer}
                />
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
