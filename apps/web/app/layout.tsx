import { Activity } from 'lucide-react';
import type { Metadata } from 'next';
import { Sora } from 'next/font/google';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { MainNav } from '@/components/main-nav';
import { loadConfig } from '@/src/core';
import { SITE_DESCRIPTION, SITE_NAME, shareMetadata } from '@/src/share';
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
    title: { template: `%s · ${SITE_NAME}`, default: SITE_NAME },
    ...shareMetadata(SITE_NAME, SITE_DESCRIPTION, noteBaseUrl),
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={sora.variable}>
      <body className="font-sans text-app-ink antialiased">
        <div className="app-frame">
          <div className="app-shell min-h-dvh bg-app-panel md:min-h-[calc(100dvh-2rem)]">
            <header className="border-b border-app-hairline-strong">
              <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-2 px-4 py-1.5">
                <Link href="/" className="flex min-h-10 items-center gap-2 text-lead font-semibold">
                  <span className="inline-flex size-7 items-center justify-center rounded-lg bg-app-accent text-app-on-accent">
                    <Activity className="size-4" aria-hidden />
                  </span>
                  Angler Movers
                </Link>
                <MainNav />
              </div>
            </header>
            <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
