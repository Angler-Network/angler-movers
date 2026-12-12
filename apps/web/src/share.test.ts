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

  it('names the address of a note page as its canonical link, and a published article as an article', () => {
    const page = { path: '/who-knew/1-abc', publishedTime: '2026-12-12T00:47:00.000Z' };
    const meta = shareMetadata(
      'PYTH: trades before the news',
      'PYTH.',
      'https://movers.example.com',
      '/who-knew/1-abc/image',
      page,
    );
    expect(meta.alternates?.canonical).toBe('https://movers.example.com/who-knew/1-abc');
    expect(meta.openGraph).toMatchObject({
      type: 'article',
      publishedTime: '2026-12-12T00:47:00.000Z',
    });
  });

  it('names no canonical link without the address of the web view, rather than one on localhost', () => {
    const meta = shareMetadata('t', 'd', undefined, undefined, { path: '/notes/1' });
    expect(meta.alternates).toBeUndefined();
    expect(meta.openGraph).toMatchObject({ type: 'website' });
  });
});
