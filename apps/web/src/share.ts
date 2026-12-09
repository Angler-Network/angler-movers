import type { Metadata } from 'next';

export const SITE_NAME = 'Angler Movers';
export const SITE_DESCRIPTION = 'Why a Solana token moved, with a source behind every figure.';

const IMAGE = { url: '/opengraph-image.png', width: 1200, height: 630, alt: SITE_NAME };

/**
 * What a chat or a social site shows for a link to a page: the title and the summary. The image is
 * the file `app/opengraph-image.png`, the same for every page. A page that sets its own `openGraph`
 * drops the image of the layout, so every page names it here. Nothing here is a secret or an address
 * of the server.
 */
export function shareMetadata(title: string, description: string): Metadata {
  return {
    description,
    openGraph: { type: 'website', siteName: SITE_NAME, title, description, images: [IMAGE] },
    twitter: { card: 'summary_large_image', title, description, images: [IMAGE] },
  };
}
