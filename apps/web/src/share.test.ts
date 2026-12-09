import { describe, expect, it } from 'vitest';
import { shareMetadata } from './share.ts';

describe('the head of a shared link', () => {
  const share = (base: string | undefined) =>
    shareMetadata('PUMP: +5.01% over the last 24 hours', 'PUMP rose.', base);

  it('carries the title, the summary and the whole address of the image for Open Graph and Twitter', () => {
    const { openGraph, twitter } = share('https://movers.example.com');
    for (const card of [openGraph, twitter]) {
      expect(card).toMatchObject({
        title: 'PUMP: +5.01% over the last 24 hours',
        description: 'PUMP rose.',
      });
      expect(card?.images).toEqual([
        expect.objectContaining({ url: 'https://movers.example.com/opengraph-image.png' }),
      ]);
    }
  });

  it('names no image without the address of the web view, rather than one on localhost', () => {
    const { openGraph, twitter } = share(undefined);
    for (const card of [openGraph, twitter]) {
      expect(card).toMatchObject({ title: 'PUMP: +5.01% over the last 24 hours' });
      expect(card).not.toHaveProperty('images');
    }
    expect(twitter).toMatchObject({ card: 'summary' });
  });
});
