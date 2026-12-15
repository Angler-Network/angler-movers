import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { loadConfig } from '@/src/core.ts';
import { sitemapBase } from '@/src/lib/api/sitemap-base.ts';

export const dynamic = 'force-dynamic';

/** Every page is public: a crawler or an agent may read it, and the sitemap lists them all. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const config = loadConfig();
  const base = sitemapBase(config.noteBaseUrl, await headers());
  return { rules: { userAgent: '*', allow: '/' }, sitemap: `${base}/sitemap.xml` };
}
