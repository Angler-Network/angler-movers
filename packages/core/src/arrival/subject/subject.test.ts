import { describe, expect, it } from 'vitest';
import { firstSentence, namedAnywhere, subjectMatch } from './subject.ts';

const news = {
  title: 'Binance will adjust the minimum price tick size for 12 perpetual contracts',
  summary:
    'Binance Futures will adjust the minimum price tick size of FARTCOINUSDT and 11 other perpetual contracts, FARTCOIN included, from 8 Dec 2026.',
};

describe('subjectMatch of a post in another language', () => {
  const korean = {
    title: 'Huma Finance completes burn of unclaimed HUMA tokens',
    summary: 'Huma Finance (HUMA) completed a burn of unclaimed tokens.',
    lang: 'ko',
    titleTranslated: true,
  };

  it("marks the title as Angler's English title and names the language of the post", () => {
    expect(subjectMatch(korean, 'HUMA', 'Huma Finance', ['title'])).toMatchObject({
      field: 'title',
      translated: true,
      language: 'Korean',
    });
  });

  it('marks the summary as a translation too when the post is in another language, even with its own title', () => {
    const own = { ...korean, title: '후마파이낸스 소각', titleTranslated: false };
    expect(subjectMatch(own, 'HUMA', 'Huma Finance', ['title', 'summary'])).toMatchObject({
      field: 'summary',
      translated: true,
      language: 'Korean',
    });
  });

  it('leaves an English post as the title of the news', () => {
    const english = { ...korean, lang: 'en', titleTranslated: false };
    expect(subjectMatch(english, 'HUMA', 'Huma Finance', ['title'])).toMatchObject({
      translated: false,
      language: undefined,
    });
  });
});

describe('subjectMatch of a name written another way', () => {
  it('finds "Pump.fun" written as "Pumpfun" or "Pump Fun", and not inside another word', () => {
    const glued = { title: 'Perps via Pumpfun have crossed $3.36B in volume' };
    const spaced = { title: 'Pump Fun co-founder Alon stated that its perps business grew' };
    const inside = { title: 'Pumpfunding round closes' };
    expect(subjectMatch(glued, 'PUMP', 'Pump.fun', ['title'])).toMatchObject({
      kind: 'name',
      quote: 'Perps via Pumpfun have crossed $3.36B in volume',
    });
    expect(subjectMatch(spaced, 'PUMP', 'Pump.fun', ['title'])?.kind).toBe('name');
    expect(subjectMatch(inside, 'PUMP', 'Pump.fun', ['title'])).toBeUndefined();
  });
});

describe('subjectMatch', () => {
  it('quotes the words around the symbol, in the first field that holds it', () => {
    const match = subjectMatch(news, 'FARTCOIN', 'Fartcoin', ['title', 'summary']);
    expect(match).toMatchObject({ field: 'summary', kind: 'symbol' });
    expect(match?.quote).toContain('contracts, FARTCOIN included');
    expect(match?.quote.startsWith('…')).toBe(true);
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

  it('cuts the quote at a word edge, never in the middle of a word', () => {
    const raydium = {
      title: 'Raydium update',
      summary:
        'Raydium said it can distribute 0.3% or 1% of trading volume of newly launched coins to holders.',
    };
    const quote = subjectMatch(raydium, 'Raydium', undefined, ['summary'])?.quote ?? '';
    expect(quote).toBe('Raydium said it can distribute 0.3% or 1% of trading…');
    const mid = {
      title: 'x',
      summary: `${'word '.repeat(12)}FARTCOIN ${'extraordinary '.repeat(8)}end`,
    };
    const around = subjectMatch(mid, 'FARTCOIN', undefined, ['summary'])?.quote ?? '';
    for (const part of around.replaceAll('…', '').split(' ')) {
      expect(['word', 'FARTCOIN', 'extraordinary', 'end', '']).toContain(part);
    }
    expect(around.startsWith('…')).toBe(true);
    expect(around.endsWith('…')).toBe(true);
  });

  it('reads only the fields it is given', () => {
    expect(subjectMatch(news, 'FARTCOIN', 'Fartcoin', ['title'])).toBeUndefined();
  });

  it('takes a coin named after the first sentence of the summary as a passing mention', () => {
    const passing = {
      title: 'SEC official questions whether immutable lending contracts count as securities',
      summary:
        'An SEC official said that immutable lending contracts may not be securities. On October 26, 2026, Aave Labs, Veda and Kamino submitted a confidential legal framework paper.',
    };
    expect(subjectMatch(passing, 'KMNO', 'Kamino', ['title', 'summary'])).toBeUndefined();
    expect(namedAnywhere(passing, 'KMNO', 'Kamino')).toBe(true);
    expect(namedAnywhere(passing, 'ONE', undefined)).toBe(false);
  });

  it.each([
    ['U.S. SEC says KMNO is not a security. More later.', 'U.S. SEC says KMNO is not a security.'],
    ['Price rose 0.5 percent. Then fell.', 'Price rose 0.5 percent.'],
    ['One sentence only', 'One sentence only'],
  ])('ends the first sentence of "%s" at a full stop before a capital', (text, first) => {
    expect(firstSentence(text)).toBe(first);
  });
});
