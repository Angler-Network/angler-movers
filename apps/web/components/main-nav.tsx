'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const WALLETS = '/who-knew/buyers';

const LINKS = [
  {
    href: '/who-knew',
    label: 'Who knew',
    owns: (path: string) => path.startsWith('/who-knew') && !path.startsWith(WALLETS),
  },
  { href: '/', label: 'Moves', owns: (path: string) => path === '/' || path.startsWith('/notes') },
  { href: WALLETS, label: 'Wallets', owns: (path: string) => path.startsWith(WALLETS) },
  { href: '/grades', label: 'Track record', owns: (path: string) => path.startsWith('/grades') },
] as const;

/** The screens of the web view. The current one is marked; each link is a 44 px tap target. */
export function MainNav() {
  const path = usePathname();
  return (
    <nav
      aria-label="Main"
      className="flex w-full items-center gap-5 whitespace-nowrap text-label font-medium sm:ml-auto sm:w-auto"
    >
      {LINKS.map(({ href, label, owns }) => {
        const current = owns(path);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? 'page' : undefined}
            className={`inline-flex min-h-11 items-center border-b-2 transition-colors duration-150 ${current ? 'border-app-brand text-app-ink' : 'border-transparent text-app-muted hover:text-app-ink'}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
