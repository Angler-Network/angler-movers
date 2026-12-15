'use client';

import Link from 'next/link';
import { useNavLinks } from '@/components/layout/nav-links.ts';

/**
 * The screens of the web view, as the top bar of Angler Trade lays them out: an icon and a label, the current one on
 * the card tone. From `sm` up only; a phone has the tab bar at the bottom instead.
 */
export function MainNav() {
  return (
    <nav
      aria-label="Main"
      className="ml-auto hidden items-center gap-0.5 overflow-x-auto whitespace-nowrap sm:flex"
    >
      {useNavLinks().map(({ href, label, icon: Icon, current }) => (
        <Link
          key={href}
          href={href}
          aria-current={current ? 'page' : undefined}
          className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl px-2 text-[13px] font-medium transition-colors ${
            current
              ? 'bg-app-card text-app-ink shadow-[0_2px_8px_rgba(19,35,58,0.08)]'
              : 'text-app-muted hover:bg-app-card/60 hover:text-app-ink'
          }`}
        >
          <Icon className={`size-4 ${current ? 'text-app-accent' : ''}`} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
