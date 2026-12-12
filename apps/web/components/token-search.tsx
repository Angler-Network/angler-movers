import { Search } from 'lucide-react';
import Link from 'next/link';

/** The way to the token search from every page: a symbol or a mint opens the token page. The field itself is on that page, so no other screen holds a second one. */
export function TokenSearchLink() {
  return (
    <Link
      href="/token"
      aria-label="Find a token"
      title="Find a token by symbol or mint"
      className="ml-auto inline-flex size-11 items-center justify-center rounded-lg text-app-muted hover:text-app-ink sm:order-last sm:ml-0"
    >
      <Search className="size-5" aria-hidden />
    </Link>
  );
}

/** The token search field: a symbol or a mint opens the token page; a symbol two tokens share lists both. */
export function TokenSearch({
  id = 'token-search',
  label = 'Token or mint',
  className = 'w-full max-w-sm',
}: {
  id?: string;
  label?: string;
  className?: string;
}) {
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
            autoComplete="off"
            spellCheck={false}
            placeholder="Token or mint"
            className="min-h-11 w-full rounded-lg border border-app-hairline-strong bg-app-card py-2 pl-8 pr-3 text-body focus:border-app-focus focus:outline-none"
          />
        </div>
      </form>
    </search>
  );
}
