import { checkGrounding, type Move, type Note, noteSchema } from '@angler-movers/core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanEnv,
  dataDir,
  MAIN,
  recordedTokens,
  recordedWhoKnew,
  repo,
  withoutLinks,
} from './support.ts';

const [first] = await recordedTokens();
if (!first) throw new Error('the fixture manifest lists no token');

type Result = Awaited<ReturnType<Client['callTool']>>;
const textOf = (result: Result) => (result.content as { text: string }[])[0]?.text ?? '';
const structured = <T>(result: Result) => result.structuredContent as T;

let client: Client | undefined;
afterEach(async () => {
  await client?.close();
  client = undefined;
});

/**
 * `movers mcp` as an MCP client starts it: a process on stdio. The SDK adds HOME, USER, SHELL and the
 * like to the environment it is given; there is still no key in it.
 */
async function connect() {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [MAIN, 'mcp'],
    cwd: repo,
    env: cleanEnv({ MOVERS_DATA_DIR: await dataDir() }),
    stderr: 'ignore',
  });
  // A line on stdout that is not JSON-RPC would be reported here.
  const stray: Error[] = [];
  transport.onerror = (error) => void stray.push(error);
  client = new Client({ name: 'system-test', version: '0.0.0' });
  await client.connect(transport);
  return { client, stray };
}

describe('movers mcp, over stdio', () => {
  it('lists its tools and answers each one on demo data', async () => {
    const { client: mcp, stray } = await connect();

    const { tools } = await mcp.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'detect_moves',
      'early_buyers_active',
      'explain_token',
      'get_evidence',
      'get_move_note',
      'get_note',
      'list_move_notes',
      'list_notes',
      'list_who_knew',
      'repeat_early_buyers',
      'who_knew',
    ]);

    const detected = await mcp.callTool({ name: 'detect_moves', arguments: {} });
    expect(detected.isError).toBeFalsy();
    expect(structured<{ moves: Move[] }>(detected).moves.length).toBeGreaterThan(0);

    const explained = await mcp.callTool({
      name: 'explain_token',
      arguments: { token: first.mint },
    });
    expect(explained.isError).toBeFalsy();
    const note: Note = noteSchema.parse(structured<{ note: unknown }>(explained).note);
    expect(checkGrounding(note.draft, note.evidence)).toEqual({ ok: true });
    // The text is the terminal layout; with `markdown` every figure is a link, with no digit outside one.
    expect(textOf(explained)).not.toContain('](https://');
    expect(textOf(explained)).toMatch(/\nSources\n {2}\[1\] /);
    expect(textOf(explained)).toContain('Powered by CoinGecko API');
    const linked = await mcp.callTool({
      name: 'explain_token',
      arguments: { token: first.mint, markdown: true },
    });
    expect(textOf(linked)).toContain('](https://');
    // The first line says where the note is stored (its id has digits); the note follows.
    expect(
      withoutLinks(textOf(linked).split('\n\n').slice(1).join('\n\n')),
      'explain_token markdown',
    ).not.toMatch(/\p{N}/u);

    const evidence = await mcp.callTool({ name: 'get_evidence', arguments: { token: first.mint } });
    expect(evidence.isError).toBeFalsy();
    expect(structured<{ evidence: { id: string }[] }>(evidence).evidence.map((e) => e.id)).toEqual(
      expect.arrayContaining(note.evidence.map((item) => item.id)),
    );

    const whoKnew = await recordedWhoKnew();
    const knew = await mcp.callTool({
      name: 'who_knew',
      arguments: { query: String(whoKnew.newsId) },
    });
    expect(knew.isError).toBeFalsy();
    expect(textOf(knew)).toContain('Buyers before publication');
    // The text names each source once, by number; the structured result holds every figure with its source.
    expect(textOf(knew)).toMatch(/\nSources\n {2}\[1\] /);

    const repeat = await mcp.callTool({ name: 'repeat_early_buyers', arguments: {} });
    expect(repeat.isError).toBeFalsy();
    expect(structured<{ report: { windows: unknown[] } }>(repeat).report.windows).toHaveLength(1);
    // The finding comes first, then the short limits line and the sources: no method paragraphs, no Markdown.
    expect(textOf(repeat)).toMatch(/^No wallet is among the largest buyers/);
    expect(textOf(repeat)).not.toContain('**');
    expect(textOf(repeat)).toContain('This shows trades, not who owns a wallet or why it bought');

    const active = await mcp.callTool({ name: 'early_buyers_active', arguments: {} });
    expect(active.isError).toBeFalsy();
    expect(structured<{ notes: unknown[]; watched: number }>(active)).toEqual({
      notes: [],
      watched: 0,
    });
    expect(textOf(active)).toContain('Only pools that the agent buffers are read');

    const listed = await mcp.callTool({ name: 'list_move_notes', arguments: {} });
    expect(textOf(listed)).toContain(note.id);

    const read = await mcp.callTool({ name: 'get_move_note', arguments: { id: note.id } });
    expect(structured<{ note: Note }>(read).note).toEqual({
      ...note,
      path: `/notes/${note.id}`,
      newsSplit: [],
    });

    const missing = await mcp.callTool({
      name: 'get_move_note',
      arguments: { id: 'no-such-note' },
    });
    expect(missing.isError).toBe(true);
    expect(textOf(missing).split('\n')).toHaveLength(1);

    expect(stray).toEqual([]);
  });
});
