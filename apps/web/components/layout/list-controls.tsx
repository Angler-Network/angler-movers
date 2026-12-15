'use client';

import { useEffect, useState } from 'react';
import { readFollowed, watchFollowed } from '@/src/follow/followed-store.ts';

type Choice = 'all' | 'followed';

const ITEM = '[data-mint]';
/** What a list marks to go while no row matches the filter: its "Show more" link, which would offer rows the filter hides. */
const HIDE_WHEN_EMPTY = '[data-hide-when-empty]';

/**
 * The controls over a server-rendered list whose items carry `data-mint` and `data-search`: a field
 * that filters by symbol, name or mint, and, when this browser keeps a followed list, the chips "All"
 * and "Followed tokens". The followed tokens come first. The field filters within the chosen chip, and
 * the message counts only the rows that stay. A visitor who does nothing sees the page as it is.
 */
export function ListControls({
  label,
  placeholder,
  noun,
}: {
  label: string;
  placeholder: string;
  /** What the rows are, singular: "note", "move". */
  noun: string;
}) {
  const [mints, setMints] = useState<string[]>([]);
  const [choice, setChoice] = useState<Choice>('all');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState<number>();

  useEffect(() => {
    const update = () => setMints(readFollowed()?.mints ?? []);
    update();
    return watchFollowed(update);
  }, []);

  useEffect(() => {
    const followed = new Set(mints);
    const needle = query.trim().toLowerCase();
    let visible = 0;
    for (const item of document.querySelectorAll<HTMLElement>(ITEM)) {
      const mine = followed.has(item.dataset.mint ?? '');
      const matches = needle === '' || (item.dataset.search ?? '').includes(needle);
      const stays = matches && (choice === 'all' || mine);
      item.style.order = mine ? '0' : '1';
      item.hidden = !stays;
      if (stays) visible += 1;
    }
    setShown(visible);
    for (const element of document.querySelectorAll<HTMLElement>(HIDE_WHEN_EMPTY)) {
      element.hidden = visible === 0;
    }
  }, [mints, choice, query]);

  const chip = (value: Choice, text: string) => (
    <button
      type="button"
      aria-pressed={choice === value}
      onClick={() => setChoice(value)}
      className={`min-h-10 rounded-chip px-3 text-body transition-colors duration-150 ${
        choice === value
          ? 'bg-app-selected font-medium text-app-ink'
          : 'text-app-muted hover:text-app-ink'
      }`}
    >
      {text}
    </button>
  );
  return (
    <div className="mb-3 space-y-2">
      <label className="sr-only" htmlFor="token-filter">
        {label}
      </label>
      <input
        id="token-filter"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        className="min-h-11 w-full rounded-inset border border-app-field-border bg-app-field px-3 py-2 text-body focus:border-app-focus focus:outline-none"
      />
      {mints.length > 0 && (
        <fieldset className="inline-flex min-w-0 max-w-full flex-wrap gap-1 self-start rounded-control border-0 bg-app-chip p-[3px]">
          <legend className="sr-only">Show the tokens of</legend>
          {chip('all', 'All')}
          {chip('followed', `Followed tokens (${mints.length})`)}
        </fieldset>
      )}
      {shown === 0 && (
        <p role="status" className="text-body text-app-muted">
          {query.trim() === '' ? (
            'None of the followed tokens appears here.'
          ) : (
            <>
              No {noun} about “{query.trim()}”.{' '}
              <button
                type="button"
                onClick={() => setQuery('')}
                className="min-h-11 font-medium underline"
              >
                Clear the filter
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}
