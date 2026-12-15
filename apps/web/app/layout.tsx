import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Sora } from 'next/font/google';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { TokenSearchLink } from '@/components/home/token-search.tsx';
import { GithubButton } from '@/components/layout/github-button.tsx';
import { LiveDot } from '@/components/layout/live-dot.tsx';
import { MainNav } from '@/components/layout/main-nav.tsx';
import { MobileNav } from '@/components/layout/mobile-nav.tsx';
import { SiteFooter } from '@/components/layout/site-footer.tsx';
import { THEME_SCRIPT, ThemeToggle } from '@/components/layout/theme-toggle.tsx';
import { BrandMark } from '@/components/ui/brand-mark.tsx';
import { loadConfig } from '@/src/core.ts';
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, shareMetadata } from '@/src/notes/share/share.ts';
import './globals.css';

const sora = Sora({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sora',
  display: 'swap',
});

const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono-code', display: 'swap' });

// The address of the web view (NOTE_BASE_URL) gives the image of a shared link its whole address; without it there is none.
export function generateMetadata(): Metadata {
  const { noteBaseUrl } = loadConfig();
  return {
    ...(noteBaseUrl && { metadataBase: new URL(noteBaseUrl) }),
    title: { template: `%s · ${SITE_NAME}`, default: SITE_TITLE },
    ...shareMetadata(SITE_TITLE, SITE_DESCRIPTION, noteBaseUrl),
  };
}

// Lets the phone tab bar sit above the home indicator: env(safe-area-inset-bottom) is 0 without it.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sora.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script of our own, run before paint. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="pb-tab-bar font-sans text-app-ink antialiased sm:pb-0">
        <header className="border-b border-app-hairline bg-app-panel">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-2 px-4 py-1.5 sm:gap-x-3 md:px-6">
            <Link
              href="/"
              className="flex min-h-11 items-center gap-2 text-body font-semibold tracking-tight sm:text-title"
            >
              <BrandMark className="size-6 text-app-ink" />
              <span>
                Angler <span className="text-app-muted">Movers</span>
              </span>
            </Link>
            <LiveDot demo={loadConfig().demoMode} />
            <TokenSearchLink />
            <GithubButton />
            <span className="hidden sm:order-last sm:inline-flex">
              <ThemeToggle />
            </span>
            <MainNav />
          </div>
        </header>
        <main
          id="main"
          className="mx-auto max-w-3xl px-4 py-6 [body:has([data-wide])_&]:max-w-[1440px] md:[body:has([data-wide])_&]:px-6"
        >
          {children}
        </main>
        <SiteFooter />
        <MobileNav />
      </body>
    </html>
  );
}
