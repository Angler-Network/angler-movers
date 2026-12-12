import { Search } from 'lucide-react';

/** One field in the header: a symbol or a mint opens the token page; a symbol two tokens share lists both. */
export function TokenSearch() {
  return (
    <search className="ml-auto">
      <form action="/token" className="flex items-center">
        <label className="sr-only" htmlFor="token-search">
          Token or mint
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-app-faint"
            aria-hidden
          />
          <input
            id="token-search"
            name="q"
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="Token or mint"
            className="min-h-11 w-44 rounded-lg border border-app-hairline-strong bg-app-card py-2 pl-8 pr-3 text-body focus:border-app-focus focus:outline-none sm:w-56"
          />
        </div>
      </form>
    </search>
  );
}
