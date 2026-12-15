'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { TokenAvatar } from '@/components/ui/token/token-avatar.tsx';
import { SUGGEST_MIN_CHARS, type Suggestion } from '@/src/markets/suggestion.ts';

const DEBOUNCE_MS = 250;

/**
 * The token search field. Typing two characters shows suggestions under it; the arrow keys move
 * through them, Enter opens the one marked (or the first), Escape closes the list. Without a
 * suggestion Enter sends the text to the search page, which also works without script.
 */
export function TokenSearchField({
  id = 'token-search',
  label = 'Token or mint',
  className = 'w-full max-w-sm',
}: {
  id?: string;
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const listId = useId();
  const [text, setText] = useState('');
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const latest = useRef(0);

  useEffect(() => {
    const value = text.trim();
    if (value.length < SUGGEST_MIN_CHARS) {
      setItems([]);
      return;
    }
    const ask = ++latest.current;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/token-suggest?q=${encodeURIComponent(value)}`);
        const found = response.ok ? ((await response.json()) as Suggestion[]) : [];
        if (ask === latest.current) {
          setItems(found);
          setActive(-1);
        }
      } catch {
        if (ask === latest.current) setItems([]);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const shown = open && items.length > 0;
  const go = (item: Suggestion) => {
    setOpen(false);
    router.push(item.href);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && items.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActive((at) => (at + 1) % items.length);
    } else if (event.key === 'ArrowUp' && items.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActive((at) => (at <= 0 ? items.length - 1 : at - 1));
    } else if (event.key === 'Escape') {
      setOpen(false);
    } else if (event.key === 'Enter' && shown) {
      const item = items[active] ?? items[0];
      if (item) {
        event.preventDefault();
        go(item);
      }
    }
  };

  return (
    <search className={className}>
      <form action="/token" className="flex w-full items-center">
        <label className="sr-only" htmlFor={id}>
          {label}
        </label>
        <div className="relative w-full">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-app-faint"
            aria-hidden
          />
          <input
            id={id}
            name="q"
            type="search"
            role="combobox"
            aria-expanded={shown}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
            autoComplete="off"
            spellCheck={false}
            placeholder="Token or mint"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
            onBlur={() => setOpen(false)}
            className="min-h-11 w-full rounded-inset border border-app-field-border bg-app-field py-2 pl-8 pr-3 text-body focus:border-app-focus focus:outline-none"
          />
          <div
            id={listId}
            role="listbox"
            aria-label="Suggestions"
            hidden={!shown}
            className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-inset border border-app-hairline-strong bg-app-dialog shadow-lg"
          >
            {items.map((item, index) => (
              <div
                key={item.href}
                id={`${listId}-${index}`}
                role="option"
                tabIndex={-1}
                aria-selected={index === active}
                onMouseDown={(event) => {
                  event.preventDefault();
                  go(item);
                }}
                className={`flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-body ${
                  index === active ? 'bg-app-selected' : 'hover:bg-app-chip'
                }`}
              >
                <TokenAvatar symbol={item.symbol} image={item.image} />
                <span className="font-semibold">{item.symbol}</span>
                {item.name && item.name !== item.symbol && (
                  <span className="truncate text-app-muted">{item.name}</span>
                )}
                {typeof item.rank === 'number' && (
                  <span className="ml-auto text-label text-app-faint">Rank {item.rank}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </form>
      <p role="status" className="sr-only">
        {shown ? `${items.length} suggestions` : ''}
      </p>
    </search>
  );
}
