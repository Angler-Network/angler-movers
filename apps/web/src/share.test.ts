import { describe, expect, it } from 'vitest';
import { shareMetadata } from './share.ts';

describe('the head of a shared link', () => {
  it('carries the title, the summary and the image for Open Graph and for Twitter', () => {
    const { openGraph, twitter } = shareMetadata(
      'PUMP: +5.01% over the last 24 hours',
      'PUMP rose.',
    );
    for (const card of [openGraph, twitter]) {
      expect(card).toMatchObject({
        title: 'PUMP: +5.01% over the last 24 hours',
        description: 'PUMP rose.',
      });
      expect(card?.images).toEqual([expect.objectContaining({ url: '/opengraph-image.png' })]);
    }
  });
});
