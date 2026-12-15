'use client';

import Link from 'next/link';
import { useNavLinks } from '@/components/layout/nav-links.ts';

/**
 * The bottom tab bar of Angler Trade on a phone: the four screens, each an icon above its label, the current one in
 * ink with its icon in the accent. Below `sm` only, where the header keeps one row and leaves the nav to this bar.
 */
export function MobileNav() {
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 flex h-tab-bar items-stretch border-t border-app-hairline bg-app-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      {useNavLinks().map(({ href, label, icon: Icon, current }) => (
        <Link
          key={href}
          href={href}
          aria-current={current ? 'page' : undefined}
          className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
            current ? 'text-app-ink' : 'text-app-muted hover:text-app-ink'
          }`}
        >
          <Icon className={`size-[22px] ${current ? 'text-app-accent' : ''}`} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
