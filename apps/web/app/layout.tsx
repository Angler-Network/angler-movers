import type { Metadata } from 'next';
import { Geist_Mono, Sora } from 'next/font/google';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LiveDot } from '@/components/live-dot';
import { MainNav } from '@/components/main-nav';
import { THEME_SCRIPT, ThemeToggle } from '@/components/theme-toggle';
import { TokenSearchLink } from '@/components/token-search';
import { BrandMark } from '@/components/ui/brand-mark';
import { loadConfig } from '@/src/core';
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, shareMetadata } from '@/src/share';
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

export default function RootLayout({ children }: { children: ReactNode }) {
  const { channelUrl, agentsDocsUrl } = loadConfig();
  return (
    <html lang="en" className={`${sora.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script of our own, run before paint. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="font-sans text-app-ink antialiased">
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
        <footer className="mx-auto max-w-3xl space-y-1 px-4 pb-8 text-center text-label text-app-muted">
          {channelUrl && (
            <p>
              The agent posts its notes in a public channel:{' '}
              <a href={channelUrl} className="underline" target="_blank" rel="noopener noreferrer">
                open the channel
              </a>
              .
            </p>
          )}
          <div className="flex justify-center sm:hidden">
            <ThemeToggle />
          </div>
          <nav aria-label="For agents" className="flex flex-wrap justify-center gap-x-4">
            <span>For agents:</span>
            <a href={agentsDocsUrl} className="underline" target="_blank" rel="noopener noreferrer">
              MCP and JSON guide
            </a>
            <a href="/llms.txt" className="underline">
              llms.txt
            </a>
            <a href="/api/openapi.json" className="underline">
              OpenAPI
            </a>
          </nav>
        </footer>
      </body>
    </html>
  );
}
