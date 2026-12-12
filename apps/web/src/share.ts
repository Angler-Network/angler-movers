import type { Metadata } from 'next';

export const SITE_NAME = 'Angler Movers';
export const SITE_TITLE = 'Who knew? The trades before the news, for every Solana token.';
export const SITE_DESCRIPTION =
  'Who bought before the news? The trades in the minutes before each news item about a Solana token, and what the price did next. A source behind every figure.';

export const IMAGE = { path: '/opengraph-image.png', width: 1200, height: 630, alt: SITE_NAME };

/**
 * What a chat or a social site shows for a link to a page: the title and the summary, and the image
 * `public/opengraph-image.png`, the same for every page. The image is named by its whole address,
 * built from `baseUrl` (NOTE_BASE_URL, where the web view lives). With no `baseUrl` (the local demo)
 * the page names no image: an address on the machine of whoever builds it would mean nothing to a
 * chat that reads the link, and Next.js warns when it must guess the address. A page that sets its
 * own `openGraph` drops the image of the layout, so every page passes it here. Nothing here is a
 * secret. A note page also names its own address as the canonical link, again only with the address
 * of the web view.
 */
export function shareMetadata(
  title: string,
  description: string,
  baseUrl: string | undefined,
  /** The image of the page, when it has its own; else the one of the site. */
  imagePath: string = IMAGE.path,
  /** The page of a note: its own address (the canonical link) and, for an article, when it was published. */
  page?: { path: string; publishedTime?: string },
): Metadata {
  const { path: _site, ...size } = IMAGE;
  const images = baseUrl
    ? [{ ...size, alt: title, url: new URL(imagePath, baseUrl).href }]
    : undefined;
  return {
    description,
    ...(baseUrl && page && { alternates: { canonical: new URL(page.path, baseUrl).href } }),
    openGraph: {
      ...(page?.publishedTime
        ? { type: 'article' as const, publishedTime: page.publishedTime }
        : { type: 'website' as const }),
      siteName: SITE_NAME,
      title,
      description,
      ...(images && { images }),
    },
    twitter: {
      card: images ? 'summary_large_image' : 'summary',
      title,
      description,
      ...(images && { images }),
    },
  };
}
