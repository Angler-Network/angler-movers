import { describe, expect, it } from 'vitest';
import { subjectMatch } from './subject.ts';

const news = {
  title: 'Binance will adjust the minimum price tick size for 12 perpetual contracts',
  summary:
    'Binance Futures will adjust the minimum price tick size of FARTCOINUSDT and 11 other perpetual contracts, FARTCOIN included, from 8 Dec 2026.',
};

describe('subjectMatch', () => {
  it('quotes the words around the symbol, in the first field that holds it', () => {
    const match = subjectMatch(news, 'FARTCOIN', 'Fartcoin', ['title', 'summary']);
    expect(match).toMatchObject({ field: 'summary', kind: 'symbol' });
    expect(match?.quote).toContain('contracts, FARTCOIN included');
    expect(match?.quote.startsWith('...')).toBe(true);
  });

  it('does not take a symbol that is part of a longer word, and falls back to the name in any case', () => {
    const noun = { title: 'FARTCOINUSDT perpetual is live', summary: undefined };
    expect(subjectMatch(noun, 'FARTCOIN', undefined, ['title', 'summary'])).toBeUndefined();
    const named = { title: 'Why fartcoin rallied', summary: undefined };
    expect(subjectMatch(named, 'FRT', 'Fartcoin', ['title'])).toMatchObject({
      kind: 'name',
      quote: 'Why fartcoin rallied',
    });
  });

  it('quotes Markdown without its escapes', () => {
    const escaped = { title: 'x', summary: 'ticks: BULLA \\(0.00001\\), FARTCOIN, EIGEN' };
    expect(subjectMatch(escaped, 'FARTCOIN', undefined, ['summary'])?.quote).toBe(
      'ticks: BULLA (0.00001), FARTCOIN, EIGEN',
    );
  });

  it('quotes the words a reader sees: no link, emphasis or line break of the Markdown', () => {
    const markdown = {
      title: 'x',
      summary:
        'See [the notice](https://example.com/n) for\n\n**FARTCOIN** and `EIGEN`\ttick sizes',
    };
    expect(subjectMatch(markdown, 'FARTCOIN', undefined, ['summary'])?.quote).toBe(
      'See the notice for FARTCOIN and EIGEN tick sizes',
    );
  });

  it('reads only the fields it is given', () => {
    expect(subjectMatch(news, 'FARTCOIN', 'Fartcoin', ['title'])).toBeUndefined();
  });
});
