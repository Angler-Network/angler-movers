import { describe, expect, it } from 'vitest';
import { EVIDENCE, MOVE } from '../../testing/note-evidence.ts';
import { buildConversation } from './prompt.ts';

describe('the instructions of the note writer', () => {
  const { system } = buildConversation(MOVE, EVIDENCE);

  it('asks for a singular noun and verb with a count of one', () => {
    expect(system).toMatch(/a count of one takes the singular/);
  });

  it('leaves the holders of a move with no matching Angler news to the section that states them', () => {
    expect(system).toMatch(/do not state the holders in your sentences/);
  });
});
