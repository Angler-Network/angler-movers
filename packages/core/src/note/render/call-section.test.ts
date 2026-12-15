import { describe, expect, it } from 'vitest';
import type { Note } from '../../model.ts';
import { callsExpectation, evidenceItem } from '../../testing/grade.ts';
import { checkGrounding } from '../checks/grounding.ts';
import { callSection, withoutRiskAfterCrash } from './call-section.ts';

const evidence = [
  evidenceItem('e4', 'price_change', 'Price change of the top pool over the window', 12, 'pct'),
  evidenceItem('e8', 'trades', 'Buy trades of the top pool in the period read', 15, 'count'),
  evidenceItem('e9', 'trades', 'Sell trades of the top pool in the period read', 5, 'count'),
];

describe('callSection', () => {
  it('states the three calls with the signs that drove them, figures only as placeholders', () => {
    const section = callSection(callsExpectation());
    expect(section?.sentences.map(({ text }) => text)).toEqual([
      'Size: the model expects a large move in the next hour. It rests on {e8} buys against {e9} sells.',
      'Risk: the model expects no sharp drop in the next hour.',
      'Direction: the model expects the rise to go on. It rests on {e8} buys against {e9} sells.',
    ]);
    expect(
      checkGrounding(
        { headline: section?.title ?? '', sentences: section?.sentences ?? [] },
        evidence,
      ),
    ).toEqual({ ok: true });
  });

  it('states what a sharp drop is as a stored figure when the threshold is given', () => {
    const edge = evidenceItem('e10', 'track_record', 'Fall that counts as a sharp drop', 10, 'pct');
    const section = callSection(callsExpectation(), [], 'e10');
    expect(section?.sentences[1]).toEqual({
      text: 'Risk: the model expects no sharp drop in the next hour. A sharp drop is a low of {e10} or more under the price of the note.',
      evidence: ['e4', 'e8', 'e9', 'e10'],
    });
    expect(
      checkGrounding({ headline: section?.title ?? '', sentences: section?.sentences ?? [] }, [
        ...evidence,
        edge,
      ]),
    ).toEqual({ ok: true });
  });

  it('says the direction is unclear and still states size and risk', () => {
    const section = callSection(
      callsExpectation({ direction: { call: 'unclear', confidence: 0.55, drivers: [] } }),
    );
    expect(section?.sentences).toHaveLength(3);
    expect(section?.sentences[2]?.text).toMatch(/^Direction: unclear\./);
  });

  it('leaves out the risk call after a fall past a sharp drop, and says why, grounded', () => {
    const edge = evidenceItem('e10', 'track_record', 'Fall that counts as a sharp drop', 10, 'pct');
    const section = callSection(callsExpectation(), [], 'e10', true);
    const risk = section?.sentences.find(({ text }) => text.startsWith('Risk:'));
    expect(risk?.text).toMatch(
      /^Risk: not shown\. The token already fell by more than a sharp drop/,
    );
    expect(risk?.text).not.toContain('expects no sharp drop');
    expect(
      checkGrounding({ headline: section?.title ?? '', sentences: section?.sentences ?? [] }, [
        ...evidence,
        edge,
      ]),
    ).toEqual({ ok: true });
  });

  it('leaves out the risk call of a note stored before that rule, on a fall past a sharp drop', () => {
    const written = callSection(callsExpectation(), [], 'e10');
    if (!written) throw new Error('no section');
    const stored = (changePct: number) =>
      ({ move: { changePct }, sections: [written] }) as unknown as Note;
    // BEATCAT, 13 Dec 05:16: -55.96% in an hour, and the note said "no sharp drop".
    const risk = withoutRiskAfterCrash(stored(-55.96), 28.79).sections?.[0]?.sentences.find(
      ({ text }) => text.startsWith('Risk:'),
    );
    expect(risk?.text).toMatch(/^Risk: not shown\. .*\{e10\}/);
    expect(risk?.evidence).toEqual(['e10']);
    const rose = stored(12);
    expect(withoutRiskAfterCrash(rose, 28.79)).toBe(rose);
  });

  it('has no section for a note with no call', () => {
    expect(callSection(undefined)).toBeUndefined();
  });
});
