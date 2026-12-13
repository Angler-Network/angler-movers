import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';
import { BrandMark } from '@/components/ui/brand-mark';
import { loadConfig } from '@/src/core';

type FooterLink = { label: string; href: string };

function FootLink({ link }: { link: FooterLink }) {
  const external = /^https?:/.test(link.href);
  return (
    <a
      href={link.href}
      className="text-app-muted transition-colors hover:text-app-ink"
      {...(external && { target: '_blank', rel: 'noopener noreferrer' })}
    >
      {link.label}
    </a>
  );
}

function Column({ title, links }: { title: string; links: readonly FooterLink[] }) {
  return (
    <div>
      <p className="mb-2 font-medium text-app-ink">{title}</p>
      <ul className="space-y-1.5">
        {links.map((link) => (
          <li key={link.href}>
            <FootLink link={link} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The foot of every page: where the product sits in the Angler family, its code, its data. */
export function SiteFooter({ children }: { children?: ReactNode }) {
  const config = loadConfig();
  const { site } = config;
  const project: FooterLink[] = [
    { label: 'Source on GitHub', href: site.repo.url },
    ...(site.demoVideoUrl ? [{ label: 'Watch the demo', href: site.demoVideoUrl }] : []),
  ];
  const agents: FooterLink[] = [
    { label: 'MCP and JSON guide', href: config.agentsDocsUrl },
    { label: 'llms.txt', href: '/llms.txt' },
    { label: 'OpenAPI', href: '/api/openapi.json' },
  ];
  return (
    <footer className="mx-auto max-w-[1440px] px-4 pb-6 text-label md:px-6">
      <div className="surface-card rounded-card px-5 pt-6 pb-4 md:px-8">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:gap-12">
          <div className="space-y-2">
            <a
              href={site.anglerHomeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 font-medium text-app-ink"
            >
              <BrandMark className="size-5" />
              Part of Angler
            </a>
            <p className="max-w-sm text-app-muted">
              <a
                href={site.anglerNewsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-app-ink"
              >
                News by Angler
              </a>
              {' · '}
              <a
                href={config.attribution.coingeckoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-app-ink"
              >
                Data by CoinGecko
              </a>
            </p>
            {children}
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-6 sm:grid-cols-3 sm:gap-12">
            <Column
              title="Angler products"
              links={site.family.map(({ name, url }) => ({ label: name, href: url }))}
            />
            <Column title="This project" links={project} />
            <Column title="For agents" links={agents} />
          </nav>
        </div>
        <div className="mt-6 flex items-center justify-between gap-4 border-t border-app-hairline pt-3 text-app-muted">
          <span>© {new Date().getFullYear()} Angler</span>
          <span className="sm:hidden">
            <ThemeToggle />
          </span>
        </div>
      </div>
    </footer>
  );
}
