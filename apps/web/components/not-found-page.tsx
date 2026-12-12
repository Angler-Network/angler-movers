import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { TokenSearch } from '@/components/token-search';
import { loadConfig } from '@/src/core';

const LINKS = [
  { href: '/who-knew', label: 'See all notes' },
  { href: '/', label: 'Moves' },
  { href: '/grades', label: 'Track record' },
] as const;

/** The body of a 404 page. It carries the CoinGecko foot like every page of the web view. */
export function NotFoundPage({ message }: { message: string }) {
  return (
    <>
      <div className="py-16 text-center">
        <h1 className="text-section font-semibold">{message}</h1>
        <nav className="mt-2 flex flex-wrap justify-center gap-x-6">
          {LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="inline-flex min-h-11 items-center text-body underline"
            >
              {label}
            </Link>
          ))}
        </nav>
        <TokenSearch
          id="not-found-token-search"
          label="Find a token by symbol or mint"
          className="mx-auto mt-4 w-full max-w-sm"
        />
      </div>
      <CoingeckoAttribution url={loadConfig().attribution.coingeckoUrl} always />
    </>
  );
}
