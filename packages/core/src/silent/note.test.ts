import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import type { Move, Note } from '../model.ts';
import { UngroundedNoteError } from '../note/placeholders.ts';
import { buildConversation } from '../note/prompt.ts';
import type { NoteModel } from '../note/provider.ts';
import { renderNote } from '../note/render.ts';
import { writeNote } from '../note/write.ts';
import { silentEvidence } from './testing.ts';

const config = loadConfig({});
const move: Move = {
  token: { symbol: 'EXA', name: 'Example', mint: '1'.repeat(32) },
  trigger: 'gainers_losers',
  changePct: 31,
  window: '1h',
  detectedAt: '2026-12-08T10:00:00.000Z',
};
const model: NoteModel = {
  draft: async () => ({
    headline: 'The token moved {e1}',
    sentences: [{ text: 'It traded for {e3}.', evidence: ['e1', 'e3'] }],
  }),
};
const options = { coingeckoUrl: 'https://www.coingecko.com/en/api/' };
const FORBIDDEN = /no news (exists?|at all|anywhere)|there is no news/i;

async function silentNote(): Promise<Note> {
  const note = await writeNote(config, move, silentEvidence({ holderShare: 80 }), model);
  if (!note) throw new Error('no note');
  return note;
}

describe('a note of a silent move', () => {
  it('carries the section, built from the evidence', async () => {
    const note = await silentNote();
    expect(note.sections?.map((section) => section.title)).toEqual(['Silent move']);
  });

  it('has no section without the Angler check', async () => {
    const note = await writeNote(config, move, silentEvidence({ news: false }), model);
    expect(note?.sections).toBeUndefined();
  });

  it('renders the window, the count and a link to the source of each figure', async () => {
    const out = renderNote(await silentNote(), 'markdown', options);
    expect(out).toContain('**Silent move**');
    expect(out).toMatch(
      /No news in the Angler feed in \[2026-12-07T10:00:00.000Z to 2026-12-08T10:00:00.000Z\]\(https:\/\/api.example.com\/v1\/news/,
    );
    expect(out).toMatch(
      /returned \[0\]\(https:\/\/api.example.com[^)]*\) items for this token in this window/,
    );
    expect(out).not.toMatch(/\\[()]/);
    expect(out).toMatch(/\[\$250K\]\(https:\/\/www.geckoterminal.com\/solana\/pools\/pool1\)/);
    expect(out).not.toMatch(FORBIDDEN);
  });

  it('shows the Coingecko attribution when only the section cites Coingecko', async () => {
    const out = renderNote(await silentNote(), 'markdown', options);
    expect(out).toContain('Powered by CoinGecko API');
  });

  it('refuses to render a section with a figure that has no source', async () => {
    const note = await silentNote();
    const [section] = note.sections ?? [];
    if (!section) throw new Error('no section');
    const bad: Note = {
      ...note,
      sections: [
        { ...section, sentences: [{ text: 'Whales bought 40 percent.', evidence: ['e1'] }] },
      ],
    };
    expect(() => renderNote(bad, 'markdown', options)).toThrow(UngroundedNoteError);
  });

  it('keeps the section items away from the model: it writes no section', () => {
    const { messages } = buildConversation(move, silentEvidence({ holderShare: 80 }));
    const sent = messages.map((message) => message.content).join();
    expect(sent).not.toMatch(/news_check|new_pool|large_trades/);
    expect(sent).toContain('liquidity');
  });

  it('tells the model which onchain candidates the section lists, so it cannot call the cause unexplained', () => {
    const { system, messages } = buildConversation(move, silentEvidence({ holderShare: 80 }));
    const payload = JSON.parse(messages[0]?.content ?? '{}');
    expect(payload.silentMove).toEqual({
      onchainCandidates: ['a new pool', 'large trades', 'holder concentration'],
    });
    expect(system).toMatch(/never say that the cause is unexplained/);
  });

  it('gives the model an empty candidate list when the section lists none', () => {
    const evidence = silentEvidence({ pool: false, large: false });
    const { messages } = buildConversation(move, evidence);
    expect(JSON.parse(messages[0]?.content ?? '{}').silentMove).toEqual({ onchainCandidates: [] });
  });

  it('gives the model no silent hint for a token with news or with no Angler check', () => {
    for (const parts of [{ withNews: true }, { news: false }]) {
      const { messages } = buildConversation(move, silentEvidence(parts));
      expect(JSON.parse(messages[0]?.content ?? '{}').silentMove).toBeUndefined();
    }
  });
});
