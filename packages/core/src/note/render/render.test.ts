import { describe, expect, it } from 'vitest';
import type { Evidence, Note } from '../../data-model.ts';
import { NOTE_FORMATS } from '../../store/format.ts';
import { EVIDENCE, MOVE } from '../../testing/note-evidence.ts';
import { UngroundedNoteError } from './placeholders.ts';
import { renderNote } from './render.ts';

const options = { coingeckoUrl: 'https://www.coingecko.com/en/api/' };
const PAGE = 'https://www.coingecko.com/en/coins/example-token';

function note(headline: string, text: string, cited: string[], evidence = EVIDENCE): Note {
  return {
    id: 'n1',
    move: MOVE,
    draft: { headline, sentences: [{ text, evidence: cited }] },
    evidence: [...evidence],
    format: NOTE_FORMATS.move,
    createdAt: '2026-12-08T10:00:00.000Z',
    demo: true,
  };
}

describe('renderNote', () => {
  it('links each figure to the source of its own evidence', () => {
    const out = renderNote(
      note('The token moved {e1}', 'Price {e2}, volume {e3}.', ['e2', 'e3']),
      'markdown',
      options,
    );
    expect(out).toContain(`**The token moved [+23.40%](${PAGE})**`);
    expect(out).toContain(`[$0.00002314](${PAGE})`);
    expect(out).toContain(`[$187.50M](${PAGE})`);
  });

  it('never reads {e10} as {e1} followed by a zero', () => {
    const evidence: Evidence[] = [
      ...EVIDENCE,
      {
        ...(EVIDENCE[0] as Evidence),
        id: 'e10',
        value: 5,
        source: { ...(EVIDENCE[0] as Evidence).source, url: 'https://example.com/ten' },
      },
    ];
    const out = renderNote(
      note('The token', 'Rose {e10}, not {e1}.', ['e10', 'e1'], evidence),
      'markdown',
      options,
    );
    expect(out).toContain('Rose [5.00%](https://example.com/ten)');
    expect(out).toContain(`[+23.40%](${PAGE})`);
  });

  it('leaves parentheses plain in Markdown, and escapes them where Discord would read them', () => {
    const input = note('The token', 'Sells ({e5}) outnumbered buys.', ['e5']);
    expect(renderNote(input, 'markdown', options)).toContain('Sells (');
    expect(renderNote(input, 'markdown', options)).not.toMatch(/\\[()]/);
    expect(renderNote(input, 'discord', options)).toContain('Sells \\(');
  });

  it('ends each sentence with links to the sources it cites', () => {
    const out = renderNote(
      note('The token', 'The mint authority is {e6}.', ['e6', 'e7']),
      'markdown',
      options,
    );
    const sentence = out.split('\n\n')[1] ?? '';
    expect(sentence).toMatch(
      /\(\[Solana\]\(https:\/\/solscan\.io\/token\/\w+\), \[Angler\]\(https:\/\/news\.example\.com\//,
    );
  });

  it('adds the CoinGecko attribution only when CoinGecko data is shown', () => {
    const withCg = renderNote(note('The token', 'Price {e2}.', ['e2']), 'markdown', options);
    expect(withCg.endsWith('[Powered by CoinGecko API](https://www.coingecko.com/en/api/)')).toBe(
      true,
    );
    const withoutCg = renderNote(note('The token', 'Mint is {e6}.', ['e6']), 'markdown', options);
    expect(withoutCg).not.toContain('CoinGecko');
  });

  it('escapes external text for Telegram HTML and Discord, and shapes links per channel', () => {
    const evidence = EVIDENCE.map((item) =>
      item.id === 'e7' ? { ...item, value: 'Token <b>pumps</b> & [more](x)' } : item,
    );
    const input = note('The token', 'News: {e7}.', ['e7'], evidence);
    const telegram = renderNote(input, 'telegram', options);
    expect(telegram).toContain('>Token &lt;b&gt;pumps&lt;/b&gt; &amp; [more](x)</a>');
    expect(telegram).toContain('<b>The token</b>');
    const discord = renderNote(input, 'discord', options);
    expect(discord).toContain('\\[more\\]\\(x\\)](<https://news.example.com/story>)');
  });

  it('cannot be broken out of a link by a newline in a source URL', () => {
    const evidence = EVIDENCE.map((item) =>
      item.id === 'e2'
        ? {
            ...item,
            source: { ...item.source, url: 'https://a.example/x\n[Fake](https://evil.example)' },
          }
        : item,
    );
    for (const format of ['markdown', 'discord', 'telegram'] as const) {
      const out = renderNote(note('The token', 'Price {e2}.', ['e2'], evidence), format, options);
      expect(out).not.toContain('\n[Fake]');
      if (format !== 'telegram') expect(out).not.toContain('](https://evil.example');
    }
  });

  it('breaks @everyone and @here in Discord text and link labels', () => {
    const evidence = EVIDENCE.map((item) =>
      item.id === 'e7' ? { ...item, value: '@everyone buy now' } : item,
    );
    const out = renderNote(
      note('The token', 'News: {e7}. Ask @here.', ['e7'], evidence),
      'discord',
      options,
    );
    expect(out).not.toMatch(/@(everyone|here)/);
    expect(out).toContain('@\u200beveryone');
    expect(out).toContain('@\u200bhere');
  });

  it('refuses to render a note that fails the grounding check', () => {
    expect(() =>
      renderNote(note('The token up 23%', 'Price {e2}.', ['e2']), 'markdown', options),
    ).toThrow(UngroundedNoteError);
  });
});
