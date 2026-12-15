import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { Move, Note } from '../../data-model.ts';
import { buildConversation } from '../../note/llm/prompt.ts';
import type { NoteModel } from '../../note/llm/provider.ts';
import { UngroundedNoteError } from '../../note/render/placeholders.ts';
import { renderNote } from '../../note/render/render.ts';
import { writeNote } from '../../note/write.ts';
import { silentEvidence } from '../../testing/silent.ts';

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

describe('a note written while the Angler feed could not be read', () => {
  const unread = silentEvidence({ news: false, unread: true, pool: false, large: false });

  it('says the news is not checked, never that there is no news, and has no silent section', async () => {
    const note = await writeNote(config, move, unread, {
      draft: async () => ({
        headline: 'The pool holds {e2}',
        sentences: [{ text: 'The top pool holds {e2} in liquidity.', evidence: ['e2'] }],
      }),
    });
    expect(note?.sections?.map((section) => section.title)).toEqual(['News not checked']);
    const out = renderNote(note as Note, 'markdown', options);
    expect(out).toMatch(
      /The Angler feed could not be read: \[Angler is not answering \(HTTP 500\)\. Run again later\.\]\([^)]+\) The news for this token is not checked\./,
    );
    expect(out).not.toMatch(FORBIDDEN);
    expect(out).not.toContain('No matching Angler news');
  });

  it('tells the model, and keeps the item away from it', () => {
    const sent = buildConversation(move, unread)
      .messages.map((m) => m.content)
      .join();
    expect(sent).toContain('"newsNotRead":true');
    expect(sent).not.toContain('Angler feed was read');
  });
});

describe('a note of a move with no matching Angler news', () => {
  it('carries the section, built from the evidence', async () => {
    const note = await silentNote();
    expect(note.sections?.map((section) => section.title)).toEqual(['No matching Angler news']);
  });

  it('renders the window, the count and a link to the source of each figure', async () => {
    const out = renderNote(await silentNote(), 'markdown', options);
    expect(out).toContain('**No matching Angler news**');
    expect(out).toMatch(
      /No news in the Angler feed in \[7 Dec 2026, 10:00 UTC to 8 Dec 2026, 10:00 UTC\]\(https:\/\/api.example.com\/v1\/news/,
    );
    expect(out).toMatch(
      /returned \[0\]\(https:\/\/api.example.com[^)]*\) items that have this token as their subject in this window/,
    );
    expect(out).not.toMatch(/\\[()]/);
    expect(out).toMatch(/\[\$250.00K\]\(https:\/\/www.geckoterminal.com\/solana\/pools\/pool1\)/);
    expect(out).not.toMatch(FORBIDDEN);
  });

  it('shows the CoinGecko attribution when only the section cites CoinGecko', async () => {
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

  it.each([
    [
      'every candidate',
      { holderShare: 80 },
      ['a new pool', 'large trades', 'holder concentration'],
    ],
    ['no candidate', { pool: false, large: false }, []],
  ] as const)(
    'tells the model which onchain candidates the section lists: %s',
    (_name, parts, candidates) => {
      const { system, messages } = buildConversation(move, silentEvidence(parts));
      const payload = JSON.parse(messages[0]?.content ?? '{}');
      expect(payload.noMatchingAnglerNews).toEqual({ onchainCandidates: candidates });
      expect(system).toMatch(/never say that the cause is unexplained/);
    },
  );

  it('gives the model no silent hint for a token with news or with no Angler check', () => {
    for (const parts of [{ withNews: true }, { news: false }]) {
      const { messages } = buildConversation(move, silentEvidence(parts));
      expect(JSON.parse(messages[0]?.content ?? '{}').noMatchingAnglerNews).toBeUndefined();
    }
  });
});
