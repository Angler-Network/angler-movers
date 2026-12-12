import { describe, expect, it } from 'vitest';
import { newsNotChecked, summaryLine } from './card-states.ts';

describe('the states of a move card', () => {
  it('says how long a pending summary takes, from the pass interval', () => {
    expect(summaryLine({ state: 'ok' }, 300)).toBe('Summary in about 5 min');
    expect(summaryLine({ state: 'unknown' }, 20)).toBe('Summary in about 1 min');
  });

  it('names the reason and the time when the model does not answer', () => {
    expect(summaryLine({ state: 'failing', lastOkAt: '2026-12-12T17:40:00.000Z' }, 300)).toBe(
      'No summary: the language model has not answered since 17:40 UTC, 12 Dec 2026',
    );
    expect(summaryLine({ state: 'failing' }, 300)).toBe(
      'No summary: the language model is not answering',
    );
  });

  it('names the time of a card made without the news feed', () => {
    expect(newsNotChecked('2026-12-12T17:40:00.000Z')).toBe(
      'News not checked: the Angler feed did not answer at 17:40 UTC, 12 Dec 2026.',
    );
  });
});
