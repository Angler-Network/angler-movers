import type { ActivityReport } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { whoKnewLine } from './activity-line.ts';

const NOW = Date.parse('2026-12-12T18:00:00Z');

/** The numbers of the breakdown "N coin tags read (...): a kept, b reason, c reason." */
function breakdown(line: string): { whole: number; parts: number[] } {
  const number = (text: string) => Number(text.replaceAll(',', ''));
  const match = /([\d,]+) coin tags? read \([^)]*\): ([^.]*)\./.exec(line);
  if (!match?.[1] || match[2] === undefined) throw new Error(`no breakdown in: ${line}`);
  const parts = match[2].split(', ').map((part) => number(part.split(' ')[0] ?? ''));
  return { whole: number(match[1]), parts };
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe('the Who knew status line', () => {
  const live: ActivityReport = {
    lastNoteAt: '2026-12-12T15:00:00Z',
    hours: 24,
    tags: 501,
    events: 7,
    notes: 3,
    skipped: [
      { reason: 'not a Solana token', count: 362 },
      { reason: 'not about the token', count: 118 },
      { reason: 'price alert or market recap', count: 9 },
      { reason: 'duplicate of an earlier item', count: 5 },
    ],
  };

  it('breaks the coin tags read into kept and skipped, and counts the notes apart', () => {
    expect(whoKnewLine(live, NOW)).toBe(
      'Who knew: last note 3h ago. Last 24 h: 501 coin tags read (a news item tagged with two coins counts twice): 7 kept as news about a Solana token, 362 not a Solana token, 118 not about the token, 9 price alert or market recap, 5 duplicate of an earlier item. 3 notes written in that time, live or by the backfill of earlier news.',
    );
  });

  it('gives parts that add up to the tags read', () => {
    const { whole, parts } = breakdown(whoKnewLine(live, NOW));
    expect(whole).toBe(live.tags);
    expect(sum(parts)).toBe(whole);
  });

  it('names the kept tags even when none was kept, so the skips still add up', () => {
    const line = whoKnewLine(
      {
        lastNoteAt: '2026-12-12T01:00:00Z',
        hours: 24,
        tags: 1040,
        events: 0,
        notes: 0,
        skipped: [
          { reason: 'not a Solana token', count: 1038 },
          { reason: 'price alert or market recap', count: 2 },
        ],
      },
      NOW,
    );
    expect(line).toBe(
      'Who knew: last note 17h ago. Last 24 h: 1,040 coin tags read (a news item tagged with two coins counts twice): 0 kept as news about a Solana token, 1,038 not a Solana token, 2 price alert or market recap. 0 notes written in that time, live or by the backfill of earlier news.',
    );
    expect(sum(breakdown(line).parts)).toBe(1040);
  });

  it('keeps the notes the backfill wrote when no tag was read', () => {
    expect(
      whoKnewLine(
        {
          lastNoteAt: '2026-12-12T17:30:00Z',
          hours: 24,
          tags: 0,
          events: 0,
          notes: 1,
          skipped: [],
        },
        NOW,
      ),
    ).toBe(
      'Who knew: last note 30m ago. Last 24 h: no coin tag read. 1 note written in that time, live or by the backfill of earlier news.',
    );
  });

  it('says so when no note and no tag exist', () => {
    expect(whoKnewLine({ hours: 24, tags: 0, events: 0, notes: 0, skipped: [] }, NOW)).toBe(
      'Who knew: no note written yet. Last 24 h: no coin tag read.',
    );
  });
});
