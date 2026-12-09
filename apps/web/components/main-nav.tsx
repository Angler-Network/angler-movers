'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: 'Moves', owns: (path: string) => path === '/' || path.startsWith('/notes') },
  { href: '/who-knew', label: 'Who knew?', owns: (path: string) => path.startsWith('/who-knew') },
  { href: '/grades', label: 'Track record', owns: (path: string) => path.startsWith('/grades') },
] as const;

/** The three screens of the web view. The current one is marked; each link is a 40 px tap target. */
export function MainNav() {
  const path = usePathname();
  return (
    <nav
      aria-label="Main"
      className="flex w-full items-center gap-4 whitespace-nowrap text-caption sm:ml-auto sm:w-auto"
    >
      {LINKS.map(({ href, label, owns }) => {
        const current = owns(path);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? 'page' : undefined}
            className={`inline-flex min-h-10 items-center ${current ? 'font-semibold text-app-ink' : 'text-app-muted hover:text-app-ink'}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
