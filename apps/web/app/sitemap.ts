import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { loadConfig } from '@/src/core.ts';
import { sitemapBase } from '@/src/lib/api/sitemap-base.ts';
import { listNotes } from '@/src/notes/notes.ts';
import { listWhoKnew } from '@/src/who-knew/who-knew.ts';

export const dynamic = 'force-dynamic';

const PAGES = [
  '/',
  '/who-knew',
  '/who-knew/buyers',
  '/who-knew/active',
  '/grades',
  '/grades/method',
  '/token',
  '/run',
  '/alerts',
];

/** Every page and every stored note, so a crawler or an agent finds them without following links. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const config = loadConfig();
  const base = sitemapBase(config.noteBaseUrl, await headers());
  const [whoKnew, moves] = await Promise.all([listWhoKnew(config), listNotes(config)]);
  return [
    ...PAGES.map((path) => ({ url: `${base}${path}` })),
    ...whoKnew.map((note) => ({
      url: `${base}/who-knew/${note.id}`,
      lastModified: note.priceAfter?.refreshedAt ?? note.createdAt,
    })),
    ...moves.map((note) => ({ url: `${base}/notes/${note.id}`, lastModified: note.createdAt })),
  ];
}
