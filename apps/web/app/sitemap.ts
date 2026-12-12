import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { loadConfig } from '@/src/core';
import { listNotes } from '@/src/notes';
import { listWhoKnew } from '@/src/who-knew';

export const dynamic = 'force-dynamic';

/** A sitemap needs full addresses: the address the request came to when no base address is set. */
async function requestOrigin(): Promise<string> {
  const request = await headers();
  const host = request.get('x-forwarded-host') ?? request.get('host') ?? 'localhost';
  return `${request.get('x-forwarded-proto') ?? 'http'}://${host}`;
}

const PAGES = ['/', '/who-knew', '/who-knew/buyers', '/grades', '/grades/method', '/token'];

/** Every page and every stored note, so a crawler or an agent finds them without following links. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const config = loadConfig();
  const base = (config.noteBaseUrl ?? (await requestOrigin())).replace(/\/+$/, '');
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
