'use client';

import { useEffect, useRef, useState } from 'react';
import { FigureSheetBody } from '@/components/note/figures/figure-sheet-body.tsx';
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
        <FigureSheetBody
          figure={figure}
          trades={trades}
          explorer={details.explorer}
          all={all}
          onShowAll={() => setAll(true)}
          onClose={() => dialog.current?.close()}
        />
      )}
    </dialog>
  );
}
