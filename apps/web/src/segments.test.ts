import { describe, expect, it } from 'vitest';
import {
  formatValue,
  llmFixturesDir,
  loadConfig,
  loadNoteFixtures,
  UngroundedNoteError,
} from './core.ts';
import { toPlainText, toSegments } from './segments.ts';

const fixtures = await loadNoteFixtures(llmFixturesDir(loadConfig({ NODE_ENV: 'test' })));

describe('toSegments', () => {
  it('turns every placeholder of a recorded note into a figure linked to its own evidence', () => {
    expect(fixtures.length).toBeGreaterThan(0);
    for (const { draft, evidence } of fixtures) {
      const byId = new Map(evidence.map((item) => [item.id, item]));
      const texts = [draft.headline, ...draft.sentences.map((sentence) => sentence.text)];
      for (const text of texts) {
        const segments = toSegments(text, evidence);
        for (const segment of segments) {
          if (segment.kind === 'figure') {
            const item = byId.get(segment.id);
            if (!item) throw new Error(`no evidence ${segment.id}`);
            expect(segment.text).toBe(formatValue(item));
            expect(segment.url).toBe(item.source.url);
          } else {
            expect(segment.text).not.toMatch(/[{}]/);
          }
        }
        expect(toPlainText(segments)).not.toMatch(/\{e\d+\}/);
      }
    }
  });

  it('reads {e10} as one id, not as {e1} followed by a zero', () => {
    const first = fixtures[0]?.evidence[0];
    if (!first) throw new Error('no fixture');
    const evidence = [first, { ...first, id: 'e10', value: 5, unit: 'count' as const }];
    const segments = toSegments('{e10} and {e1}', evidence);
    expect(segments.map((segment) => segment.text)).toEqual(['5', ' and ', formatValue(first)]);
  });

  it('refuses a placeholder that has no evidence', () => {
    expect(() => toSegments('{e99}', fixtures[0]?.evidence ?? [])).toThrow(UngroundedNoteError);
  });
});
