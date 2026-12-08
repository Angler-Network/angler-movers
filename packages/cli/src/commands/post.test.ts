import { expect, it } from 'vitest';
import { shortContents } from './post.ts';

it.each([
  [{ link: false, attribution: true }, 'the headline and the CoinGecko attribution'],
  [{ link: true, attribution: false }, 'the headline and a link to the full note'],
  [
    { link: true, attribution: true },
    'the headline, a link to the full note and the CoinGecko attribution',
  ],
  [{ link: false, attribution: false }, 'the headline'],
])('names what a short post holds: %j', (short, said) => {
  expect(shortContents(short)).toBe(said);
});
