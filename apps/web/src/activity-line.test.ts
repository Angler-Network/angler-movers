import { describe, expect, it } from 'vitest';
import { whoKnewLine } from './activity-line.ts';

const NOW = Date.parse('2026-12-12T18:00:00Z');

describe('the Who knew status line', () => {
  it('says when the last note was written and what became of the tags read', () => {
    expect(
      whoKnewLine(
        {
          lastNoteAt: '2026-12-12T01:00:00Z',
          hours: 24,
          tags: 1040,
          events: 2,
          notes: 0,
          skipped: [
            { reason: 'not a Solana token', count: 1038 },
            { reason: 'price alert or market recap', count: 2 },
          ],
        },
        NOW,
      ),
    ).toBe(
      'Who knew: last note 17 hours ago. Last 24 h: 1,040 news tags read, 0 notes written, 1,038 not a Solana token, 2 price alert or market recap.',
    );
  });

  it('says so when no note and no tag exist', () => {
    expect(whoKnewLine({ hours: 24, tags: 0, events: 0, notes: 0, skipped: [] }, NOW)).toBe(
      'Who knew: no note written yet. Last 24 h: no news tag read.',
    );
  });
});
