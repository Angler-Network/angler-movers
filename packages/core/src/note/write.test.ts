import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config.ts';
import { llmFixturesDir, loadNoteFixtures } from './fixtures.ts';
import { checkGrounding } from './grounding.ts';
import type { NoteModel } from './provider.ts';
import { renderNote } from './render.ts';
import { EVIDENCE, MOVE } from './testdata/evidence.ts';
import { writeDraft, writeNote } from './write.ts';

const good = {
  headline: 'The token jumped {e1}',
  sentences: [{ text: 'The price is {e2}.', evidence: ['e2'] }],
};
const ungrounded = { ...good, headline: 'The token jumped 23%' };

/** A fake provider: no network, answers from a script. */
function fakeModel(...answers: unknown[]) {
  const draft = vi.fn<NoteModel['draft']>();
  for (const answer of answers) draft.mockResolvedValueOnce(answer);
  return { draft };
}

describe('writeDraft', () => {
  it('retries once with the error list, then accepts a grounded draft', async () => {
    const model = fakeModel(ungrounded, good);
    expect(await writeDraft(MOVE, EVIDENCE, model)).toEqual(good);
    expect(model.draft).toHaveBeenCalledTimes(2);
    const feedback = model.draft.mock.calls[1]?.[2];
    expect(feedback?.previous).toEqual(ungrounded);
    expect(feedback?.issues).toEqual([
      expect.objectContaining({ where: 'headline', problem: expect.stringContaining('numerals') }),
    ]);
  });

  it('gives up after the retry and returns no draft', async () => {
    const model = fakeModel(ungrounded, ungrounded);
    expect(await writeDraft(MOVE, EVIDENCE, model)).toBeNull();
    expect(model.draft).toHaveBeenCalledTimes(2);
  });

  it('treats output that is not the draft shape as a failed attempt', async () => {
    const model = fakeModel('Sure! Here is a note', good);
    expect(await writeDraft(MOVE, EVIDENCE, model)).toEqual(good);
    expect(model.draft.mock.calls[1]?.[2]?.issues[0]?.where).toBe('output');
  });
});

describe('demo mode', () => {
  const config = loadConfig({});

  it('has at least one recorded fixture, and every one parses', async () => {
    expect((await loadNoteFixtures(llmFixturesDir(config))).length).toBeGreaterThan(0);
  });

  it('writes a grounded note that renders in every format, for each recorded fixture', async () => {
    for (const { move, evidence, draft } of await loadNoteFixtures(llmFixturesDir(config))) {
      expect(checkGrounding(draft, evidence)).toEqual({ ok: true });
      const note = await writeNote(config, move, evidence);
      expect(note?.demo).toBe(true);
      if (!note) continue;
      for (const format of ['markdown', 'telegram', 'discord'] as const) {
        expect(renderNote(note, format, config.attribution)).toContain('CoinGecko');
      }
    }
  });

  it('stores the expectation with its inputs when the evidence supports one', async () => {
    const stored = [];
    for (const { move, evidence } of await loadNoteFixtures(llmFixturesDir(config))) {
      const note = await writeNote(config, move, evidence);
      if (note?.expectation) stored.push(note.expectation);
    }
    expect(stored.length).toBeGreaterThan(0);
    for (const expectation of stored) {
      expect(expectation.thresholds).toEqual(config.grade.thresholds);
      expect(expectation.inputs.buys + expectation.inputs.sells).toBeGreaterThanOrEqual(
        config.grade.thresholds.minTrades,
      );
    }
  });

  it('shows the recorded evidence, never the caller evidence, so a figure is the one recorded', async () => {
    for (const { move, evidence } of await loadNoteFixtures(llmFixturesDir(config))) {
      const note = await writeNote(config, move, EVIDENCE);
      expect(note?.evidence).toEqual(evidence);
    }
  });
});
