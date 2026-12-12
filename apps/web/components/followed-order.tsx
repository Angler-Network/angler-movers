'use client';

import { useEffect, useState } from 'react';
import { readFollowed, watchFollowed } from '@/src/followed-store';

type Choice = 'all' | 'followed';

const ITEM = '[data-mint]';

/**
 * The chips "All" and "Followed tokens" over a list whose items carry `data-mint`. With a followed
 * list in this browser, the items of those tokens come first; with "Followed tokens" the others are
 * hidden. The list is server-rendered for everyone; this only reorders and hides, so a visitor with
 * no list sees the page as it is.
 */
export function FollowedOrder({ label }: { label: string }) {
  const [mints, setMints] = useState<string[]>([]);
  const [choice, setChoice] = useState<Choice>('all');

  useEffect(() => {
    const update = () => setMints(readFollowed()?.mints ?? []);
    update();
    return watchFollowed(update);
  }, []);

  useEffect(() => {
    const followed = new Set(mints);
    for (const item of document.querySelectorAll<HTMLElement>(ITEM)) {
      const mine = followed.has(item.dataset.mint ?? '');
      item.style.order = mine ? '0' : '1';
      item.hidden = choice === 'followed' && !mine;
    }
  }, [mints, choice]);

  if (mints.length === 0) return null;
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
    <fieldset className="mb-3 flex min-w-0 flex-wrap gap-2 border-0 p-0">
      <legend className="sr-only">{label}</legend>
      {chip('all', 'All')}
      {chip('followed', `Followed tokens (${mints.length})`)}
    </fieldset>
  );
}
