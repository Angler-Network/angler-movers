import { describe, expect, it } from 'vitest';
import type { Evidence } from '../../data-model.ts';
import { EVIDENCE, MOVE } from '../../testing/note-evidence.ts';
import { formatValue } from '../format.ts';
import { citedSources, showsCoingecko } from './cited.ts';
import {
  evidenceById,
  splitPlaceholders,
  toPlainText,
  UngroundedNoteError,
} from './placeholders.ts';

const byId = evidenceById(EVIDENCE);

describe('splitPlaceholders', () => {
  it('writes each figure as the formatted value of its own evidence', () => {
    expect(toPlainText('Price {e2}, volume {e3}.', byId)).toBe(
      `Price ${formatValue(byId.get('e2') as Evidence)}, volume ${formatValue(byId.get('e3') as Evidence)}.`,
    );
  });

  it('refuses a placeholder that has no evidence', () => {
    expect(() => splitPlaceholders('{e99}', byId)).toThrow(UngroundedNoteError);
  });
});

describe('citedSources', () => {
  it('lists one link per page and numbers a provider cited more than once', () => {
    const other: Evidence = {
      ...(EVIDENCE[1] as Evidence),
      id: 'e8',
      source: { ...(EVIDENCE[1] as Evidence).source, url: 'https://www.coingecko.com/en/other' },
    };
    const sources = citedSources(['e2', 'e3', 'e8', 'e6'], evidenceById([...EVIDENCE, other]));
    expect(sources.map((source) => source.name)).toEqual(['CoinGecko 1', 'CoinGecko 2', 'Solana']);
  });
});

describe('showsCoingecko', () => {
  const note = (text: string, cited: string[]) => ({
    draft: { headline: 'The token', sentences: [{ text, evidence: cited }] },
    evidence: EVIDENCE,
    move: MOVE,
  });

  it('is true when a shown figure or a cited source comes from CoinGecko', () => {
    expect(showsCoingecko(note('Price {e2}.', ['e2']))).toBe(true);
    expect(showsCoingecko(note('Mint is {e6}.', ['e6', 'e1']))).toBe(true);
  });

  it('is false when the note shows no CoinGecko data, even if its evidence has some', () => {
    expect(showsCoingecko(note('Mint is {e6}.', ['e6']))).toBe(false);
  });
});

describe('a figure next to words that already say its sign or its unit', () => {
  const change = (id: string, value: number): Evidence => ({
    ...(EVIDENCE[0] as Evidence),
    id,
    value,
  });
  const share: Evidence = {
    ...(EVIDENCE[0] as Evidence),
    id: 'e21',
    kind: 'holders',
    value: 59.69,
  };
  const evidence = evidenceById([
    ...EVIDENCE,
    change('e20', -34.69),
    share,
    { ...(EVIDENCE[1] as Evidence), id: 'e22', value: 0.0008332 },
  ]);

  it.each([
    ['QI fell {e20} over the last day', 'QI fell 34.69% over the last day'],
    ['QI down {e20}', 'QI down 34.69%'],
    ['It rose by {e1} in the pool', 'It rose by 23.40% in the pool'],
    ['The change of the top pool is up {e1} percent.', 'The change of the top pool is up 23.40%.'],
    ['It showed a change of {e1}', 'It showed a change of +23.40%'],
    ['The change was {e20} percent', 'The change was −34.69%'],
    ['Holders hold {e21} percent of supply', 'Holders hold 59.69% of supply'],
    [
      'A high of {e22} USD and a low of {e2} US dollars',
      'A high of $0.0008332 and a low of $0.00002314',
    ],
  ])('writes %j as %j', (text, expected) => {
    expect(toPlainText(text, evidence)).toBe(expected);
  });
});
