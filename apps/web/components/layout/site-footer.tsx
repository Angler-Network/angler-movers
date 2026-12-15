import Link from 'next/link';
import { Suspense } from 'react';
import { GITHUB_MARK, Stars } from '@/components/layout/github-button.tsx';
import { ThemeToggle } from '@/components/layout/theme-toggle.tsx';
import { BrandMark } from '@/components/ui/brand-mark.tsx';
import { loadConfig } from '@/src/core.ts';

const LINK = 'inline-flex items-center gap-1.5 transition-colors hover:text-app-ink';
const OUT = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** The foot of every page, one row: the code with its stars, the demo when it is out, Angler, the data. */
export function SiteFooter() {
  const config = loadConfig();
  const { site } = config;
  return (
    <footer className="mx-auto max-w-[1440px] px-4 pb-6 md:px-6">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-app-hairline pt-4 text-label text-app-muted">
        <a href={site.repo.url} className={LINK} {...OUT}>
          <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5">
            <path d={GITHUB_MARK} fill="currentColor" />
          </svg>
          Source on GitHub
          <Suspense fallback={null}>
            <Stars repo={site.repo} />
          </Suspense>
        </a>
        {site.demoVideoUrl && (
          <a href={site.demoVideoUrl} className={LINK} {...OUT}>
            Watch the demo
          </a>
        )}
        {config.alerts.username && (
          <Link href="/alerts" className={LINK}>
            Telegram alerts
          </Link>
        )}
        <a href={site.anglerHomeUrl} className={LINK} {...OUT}>
          <BrandMark className="size-3.5" />
          by Angler
        </a>
        <a href={config.attribution.coingeckoUrl} className={LINK} {...OUT}>
          Data by CoinGecko
        </a>
        <span className="ml-auto sm:hidden">
          <ThemeToggle />
        </span>
      </div>
    </footer>
  );
}
