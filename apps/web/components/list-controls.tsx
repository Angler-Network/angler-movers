'use client';

import { useEffect, useState } from 'react';
import { readFollowed, watchFollowed } from '@/src/followed-store';

type Choice = 'all' | 'followed';

const ITEM = '[data-mint]';

/**
 * The controls over a server-rendered list whose items carry `data-mint` and `data-search`: a field
 * that filters by symbol, name or mint, and, when this browser keeps a followed list, the chips "All"
 * and "Followed tokens". The followed tokens come first. The field filters within the chosen chip, and
 * the message counts only the rows that stay. A visitor who does nothing sees the page as it is.
 */
export function ListControls({ label, placeholder }: { label: string; placeholder: string }) {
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
  }, [mints, choice, query]);

  const chip = (value: Choice, text: string) => (
    <button
      type="button"
      aria-pressed={choice === value}
      onClick={() => setChoice(value)}
      className={`min-h-11 rounded-full border px-4 text-body ${
        choice === value
          ? 'border-app-accent text-app-ink'
          : 'border-app-hairline-strong text-app-muted'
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
        className="min-h-11 w-full rounded-lg border border-app-hairline-strong bg-app-card px-3 py-2 text-body focus:border-app-focus focus:outline-none"
      />
      {mints.length > 0 && (
        <fieldset className="flex min-w-0 flex-wrap gap-2 border-0 p-0">
          <legend className="sr-only">Show the tokens of</legend>
          {chip('all', 'All')}
          {chip('followed', `Followed tokens (${mints.length})`)}
        </fieldset>
      )}
      {shown === 0 && (
        <p role="status" className="text-body text-app-muted">
          {query.trim() === ''
            ? 'None of the followed tokens appears here.'
            : `No token matches “${query.trim()}”.`}
        </p>
      )}
    </div>
  );
}
