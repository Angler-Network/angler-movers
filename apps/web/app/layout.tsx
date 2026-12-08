import { Activity } from 'lucide-react';
import type { Metadata } from 'next';
import { Sora } from 'next/font/google';
import Link from 'next/link';
import type { ReactNode } from 'react';
import './globals.css';

const sora = Sora({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sora',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { template: '%s · Angler Movers', default: 'Angler Movers' },
  description: 'Why a Solana token moved, with a source behind every figure.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={sora.variable}>
      <body className="font-sans text-app-ink antialiased">
        <div className="app-frame">
          <div className="app-shell min-h-dvh bg-app-panel md:min-h-[calc(100dvh-2rem)]">
            <header className="border-b border-app-hairline-strong">
              <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3.5">
                <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold">
                  <span className="inline-flex size-7 items-center justify-center rounded-lg bg-app-accent text-app-on-accent">
                    <Activity className="size-4" aria-hidden />
                  </span>
                  Angler Movers
                </Link>
                <nav className="ml-auto flex items-center gap-4 text-[12px] text-app-muted">
                  <Link href="/" className="hover:text-app-ink">
                    Moves
                  </Link>
                  <Link href="/who-knew" className="hover:text-app-ink">
                    Who knew?
                  </Link>
                  <Link href="/grades" className="hover:text-app-ink">
                    Track record
                  </Link>
                  <span className="hidden sm:inline">Every figure links to its source</span>
                </nav>
              </div>
            </header>
            <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
