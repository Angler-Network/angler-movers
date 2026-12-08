import { describe, expect, it } from 'vitest';
import type { Evidence } from '../model.ts';
import { citedSources, showsCoingecko } from './cited.ts';
import { formatValue } from './format.ts';
import {
  evidenceById,
  splitPlaceholders,
  toPlainText,
  UngroundedNoteError,
} from './placeholders.ts';
import { EVIDENCE, MOVE } from './testdata/evidence.ts';

const byId = evidenceById(EVIDENCE);

describe('splitPlaceholders', () => {
  it('turns each placeholder into a figure that carries its own evidence', () => {
    const segments = splitPlaceholders('Price {e2}, volume {e3}.', byId);
    expect(segments.map((segment) => segment.kind)).toEqual([
      'text',
      'figure',
      'text',
      'figure',
      'text',
    ]);
    const figures = segments.flatMap((segment) =>
      segment.kind === 'figure' ? [segment.evidence.id] : [],
    );
    expect(figures).toEqual(['e2', 'e3']);
    expect(toPlainText('Price {e2}, volume {e3}.', byId)).toBe(
      `Price ${formatValue(byId.get('e2') as Evidence)}, volume ${formatValue(byId.get('e3') as Evidence)}.`,
    );
  });

  it('reads {e10} as one id, not as {e1} followed by a zero', () => {
    const ten: Evidence = { ...(EVIDENCE[0] as Evidence), id: 'e10', value: 5, unit: 'count' };
    const segments = splitPlaceholders('{e10} and {e1}', evidenceById([...EVIDENCE, ten]));
    const ids = segments.flatMap((segment) =>
      segment.kind === 'figure' ? [segment.evidence.id] : [],
    );
    expect(ids).toEqual(['e10', 'e1']);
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

  it('is true when a shown figure or a cited source comes from Coingecko', () => {
    expect(showsCoingecko(note('Price {e2}.', ['e2']))).toBe(true);
    expect(showsCoingecko(note('Mint is {e6}.', ['e6', 'e1']))).toBe(true);
  });

  it('is false when the note shows no Coingecko data, even if its evidence has some', () => {
    expect(showsCoingecko(note('Mint is {e6}.', ['e6']))).toBe(false);
  });
});
