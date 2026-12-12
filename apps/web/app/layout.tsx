import { Activity } from 'lucide-react';
import type { Metadata } from 'next';
import { Sora } from 'next/font/google';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LiveDot } from '@/components/live-dot';
import { MainNav } from '@/components/main-nav';
import { TokenSearchLink } from '@/components/token-search';
import { loadConfig } from '@/src/core';
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, shareMetadata } from '@/src/share';
import './globals.css';

const sora = Sora({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sora',
  display: 'swap',
});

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
    <html lang="en" className={sora.variable}>
      <body className="font-sans text-app-ink antialiased">
        <header className="border-b border-app-hairline-strong">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-2 px-4 py-1.5 sm:gap-x-4">
            <Link
              href="/"
              className="flex min-h-11 items-center gap-2 text-body font-semibold sm:text-title"
            >
              <span className="inline-flex size-7 items-center justify-center rounded-lg bg-app-accent text-app-on-accent">
                <Activity className="size-4" aria-hidden />
              </span>
              Angler Movers
            </Link>
            <LiveDot demo={loadConfig().demoMode} />
            <TokenSearchLink />
            <MainNav />
          </div>
        </header>
        <main id="main" className="mx-auto max-w-3xl px-4 py-6">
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
