import { withoutTrailingSlash } from '../../core.ts';

/**
 * The base of the sitemap's full addresses: the configured address of the site. Without one, the
 * Host the server was reached at; a forwarded host is never read, since any caller can send it and
 * a sitemap must not list another domain.
 */
export function sitemapBase(configured: string | undefined, request: Pick<Headers, 'get'>): string {
  if (configured) return withoutTrailingSlash(configured);
  return `http://${request.get('host') ?? 'localhost'}`;
}
