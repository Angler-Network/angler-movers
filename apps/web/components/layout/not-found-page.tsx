import { SearchX } from 'lucide-react';
import Link from 'next/link';
import { TokenSearch } from '@/components/home/token-search.tsx';
import { StateFrame } from '@/components/layout/state-frame.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { loadConfig } from '@/src/core.ts';

const LINKS = [
  { href: '/who-knew', label: 'See all notes' },
  { href: '/', label: 'Moves' },
  { href: '/grades', label: 'Track record' },
] as const;

/**
 * The body of a 404 page: the state frame of a page not found, with the way back and a token field.
 * It carries the CoinGecko foot like every page of the web view.
 */
export function NotFoundPage({ message }: { message: string }) {
  return (
    <>
      <div className="mx-auto max-w-xl py-10">
        <StateFrame
          icon={SearchX}
          title={message}
          heading
          action={
            <nav className="flex flex-wrap justify-center gap-x-6">
              {LINKS.map(({ href, label }) => (
                <Link
                  key={href}
                  href={href}
                  className="inline-flex min-h-11 items-center text-body font-medium underline"
                >
                  {label}
                </Link>
              ))}
            </nav>
          }
        >
          It may have been removed, or the link is wrong.
          <TokenSearch
            id="not-found-token-search"
            label="Find a token by symbol or mint"
            className="mx-auto mt-4 w-full max-w-sm text-left"
          />
        </StateFrame>
      </div>
      <CoingeckoAttribution url={loadConfig().attribution.coingeckoUrl} always />
    </>
  );
}
