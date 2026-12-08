import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { loadConfig } from '@/src/core';

const LINKS = [
  { href: '/', label: 'Moves' },
  { href: '/who-knew', label: 'Who knew?' },
  { href: '/grades', label: 'Track record' },
] as const;

/** The body of a 404 page. It carries the CoinGecko foot like every page of the web view. */
export function NotFoundPage({ message }: { message: string }) {
  return (
    <>
      <div className="py-16 text-center">
        <h1 className="text-app-muted">{message}</h1>
        <nav className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1">
          {LINKS.map(({ href, label }) => (
            <Link key={href} href={href} className="underline">
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <CoingeckoAttribution url={loadConfig().attribution.coingeckoUrl} always />
    </>
  );
}
