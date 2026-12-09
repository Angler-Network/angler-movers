import { expect, it } from 'vitest';
import { shortContents } from './post.ts';

it.each([
  [
    { link: false, attribution: true, sentences: 0 },
    false,
    'the headline and the CoinGecko attribution',
  ],
  [
    { link: true, attribution: false, sentences: 0 },
    false,
    'the headline and a link to the full note',
  ],
  [{ link: false, attribution: false, sentences: 0 }, false, 'the headline'],
  [
    { link: true, attribution: true, sentences: 5 },
    true,
    'the headline, 5 sentences of the note (the news line, the flow before publication, the buyers, the price after, the coverage and the limits), a link to the full note and the CoinGecko attribution',
  ],
  [
    { link: true, attribution: true, sentences: 1 },
    false,
    'the headline, 1 sentence of the note, a link to the full note and the CoinGecko attribution',
  ],
])('names what a short post holds: %j', (short, whoKnew, said) => {
  expect(shortContents(short, whoKnew)).toBe(said);
});
