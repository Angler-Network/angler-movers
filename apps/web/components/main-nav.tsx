'use client';

import { Eye, Target, TrendingUp, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const WALLETS = '/who-knew/buyers';

const LINKS = [
  {
    href: '/who-knew',
    label: 'Who knew',
    icon: Eye,
    owns: (path: string) => path.startsWith('/who-knew') && !path.startsWith(WALLETS),
  },
  {
    href: '/',
    label: 'Moves',
    icon: TrendingUp,
    owns: (path: string) => path === '/' || path.startsWith('/notes'),
  },
  {
    href: WALLETS,
    label: 'Wallets',
    icon: Wallet,
    owns: (path: string) => path.startsWith(WALLETS),
  },
  {
    href: '/grades',
    label: 'Track record',
    icon: Target,
    owns: (path: string) => path.startsWith('/grades'),
  },
] as const;

/**
 * The screens of the web view, as the top bar of Angler Trade lays them out: an icon and a label, the current one on
 * the card tone. Each link is a 44 px tap target on a phone, where the icons give way so the four labels fit one row.
 */
export function MainNav() {
  const path = usePathname();
  return (
    <nav
      aria-label="Main"
      className="flex w-full items-center justify-between gap-0.5 overflow-x-auto whitespace-nowrap sm:ml-auto sm:w-auto sm:justify-start"
    >
      {LINKS.map(({ href, label, icon: Icon, owns }) => {
        const current = owns(path);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? 'page' : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-1.5 text-[13px] font-medium max-[359px]:text-[12px] transition-colors sm:min-h-9 sm:px-2 ${
              current
                ? 'bg-app-card text-app-ink shadow-[0_2px_8px_rgba(19,35,58,0.08)]'
                : 'text-app-muted hover:bg-app-card/60 hover:text-app-ink'
            }`}
          >
            <Icon
              className={`hidden size-4 sm:block ${current ? 'text-app-accent' : ''}`}
              aria-hidden
            />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
