import { describe, expect, it } from 'vitest';
import type { Note } from '../../data-model.ts';
import { NOTE_FORMATS } from '../../store/format.ts';
import { EVIDENCE, MOVE } from '../../testing/note-evidence.ts';
import { terminalMoveNote } from './move-terminal.ts';

const options = { coingeckoUrl: 'https://www.coingecko.com/en/api/' };

const note: Note = {
  id: 'n1',
  move: MOVE,
  draft: {
    headline: 'The token moved {e1}',
    sentences: [
      { text: 'Price {e2}, volume {e3}.', evidence: ['e2', 'e3'] },
      { text: 'Volume again {e3}.', evidence: ['e3'] },
    ],
  },
  evidence: [...EVIDENCE],
  format: NOTE_FORMATS.move,
  createdAt: '2026-12-08T10:00:00.000Z',
  demo: false,
};

describe('terminalMoveNote', () => {
  it('prints the headline first, plain figures with the numbers of their sources, and each URL once at the end', () => {
    const text = terminalMoveNote(note, options);
    const lines = text.split('\n');
    const sourcesAt = lines.indexOf('Sources');
    expect(lines[0]).toBe('The token moved +23.40%');
    expect(sourcesAt).toBeGreaterThan(0);
    expect(lines.slice(0, sourcesAt).join('\n')).not.toMatch(/https?:\/\/|\]\(|\*\*/);
    expect(lines.slice(2, sourcesAt - 1)).toEqual([
      expect.stringMatching(/^Price \$0\.00002314, volume \$187\.50M\. ?\[\d+\]/),
      expect.stringMatching(/^Volume again \$187\.50M\. ?\[\d+\]/),
    ]);
    expect(text.match(/https:\/\/www\.coingecko\.com\/en\/coins\/example-token/g)).toHaveLength(1);
    expect(text).toContain('Powered by CoinGecko API: https://www.coingecko.com/en/api/');
  });
});
