import { describe, expect, it } from 'vitest';
import type { NoteDraft } from '../../model.ts';
import { EVIDENCE } from '../../testing/note-evidence.ts';
import { checkGrounding } from './grounding.ts';

const draft = (headline: string, ...sentences: NoteDraft['sentences']): NoteDraft => ({
  headline,
  sentences,
});

function problems(result: ReturnType<typeof checkGrounding>): string[] {
  return result.ok ? [] : result.issues.map((issue) => `${issue.where}: ${issue.problem}`);
}

describe('checkGrounding', () => {
  it('accepts a draft whose figures are all placeholders of known evidence', () => {
    const result = checkGrounding(
      draft('The token jumped {e1}', {
        text: 'It trades at {e2} on {e3} volume.',
        evidence: ['e2', 'e3'],
      }),
      EVIDENCE,
    );
    expect(result).toEqual({ ok: true });
  });

  it('rejects a digit in a sentence', () => {
    const result = checkGrounding(
      draft('The token moved', { text: 'It rose 23% today.', evidence: ['e1'] }),
      EVIDENCE,
    );
    expect(problems(result)).toEqual([expect.stringContaining('sentence 1: numerals outside')]);
  });

  it('rejects a digit in the headline', () => {
    const result = checkGrounding(
      draft('The token up 23%', { text: 'It rose {e1}.', evidence: ['e1'] }),
      EVIDENCE,
    );
    expect(problems(result)).toEqual([expect.stringContaining('headline: numerals outside')]);
  });

  it.each(['٢٣', '½', '²', '①', 'Ⅻ'])(
    'rejects the numeral %s that is not an ASCII digit',
    (numeral) => {
      const result = checkGrounding(
        draft('The token moved', { text: `It rose ${numeral} points {e1}.`, evidence: ['e1'] }),
        EVIDENCE,
      );
      expect(problems(result)).toEqual([expect.stringContaining('sentence 1: numerals outside')]);
    },
  );

  it('rejects a sentence that shows a figure it does not cite', () => {
    const result = checkGrounding(
      draft('The token moved', { text: 'Volume hit {e5}.', evidence: ['e1'] }),
      EVIDENCE,
    );
    expect(problems(result)).toEqual([
      'sentence 1: shows {e5} but does not cite e5 in its evidence list.',
    ]);
  });

  it('rejects a placeholder that is not in the evidence', () => {
    const result = checkGrounding(
      draft('The token moved {e99}', { text: 'It rose {e42}.', evidence: ['e1'] }),
      EVIDENCE,
    );
    expect(problems(result)).toEqual([
      'headline: placeholder {e99} is not in the evidence.',
      'sentence 1: placeholder {e42} is not in the evidence.',
    ]);
  });

  it('rejects a cited id that is not in the evidence', () => {
    const result = checkGrounding(
      draft('The token moved', { text: 'It rose {e1}.', evidence: ['e1', 'e12'] }),
      EVIDENCE,
    );
    expect(problems(result)).toEqual(['sentence 1: cited id e12 is not in the evidence.']);
  });

  it('rejects a sentence that cites nothing', () => {
    // The schema forbids an empty list, but the check must not rely on it.
    const result = checkGrounding(
      draft('The token moved', { text: 'It moved.', evidence: [] }),
      EVIDENCE,
    );
    expect(problems(result)).toEqual(['sentence 1: cites no evidence.']);
  });

  it('reads {e10} as e10, not as {e1} followed by a digit', () => {
    const onlyE1 = EVIDENCE.filter((item) => item.id === 'e1');
    const result = checkGrounding(
      draft('The token moved', { text: 'It rose {e10}.', evidence: ['e1'] }),
      onlyE1,
    );
    expect(problems(result)).toEqual(['sentence 1: placeholder {e10} is not in the evidence.']);
  });

  it('rejects a malformed placeholder, and reports every problem at once', () => {
    const result = checkGrounding(
      draft('The token moved', { text: 'It rose {e} and then 5 {e1x}.', evidence: [] }),
      EVIDENCE,
    );
    expect(problems(result)).toHaveLength(3);
  });
});
