import { describe, expect, it } from 'vitest';
import { sitemapBase } from './sitemap-base.ts';

describe('the base of the sitemap', () => {
  it('is the configured address, whatever the request says', () => {
    const forged = new Headers({ host: 'evil.test', 'x-forwarded-host': 'evil.test' });
    expect(sitemapBase('https://movers.angler.network/', forged)).toBe(
      'https://movers.angler.network',
    );
  });

  it('never takes a forwarded host when no address is configured', () => {
    const request = new Headers({ host: 'localhost:3000', 'x-forwarded-host': 'evil.test' });
    expect(sitemapBase(undefined, request)).toBe('http://localhost:3000');
  });
});
