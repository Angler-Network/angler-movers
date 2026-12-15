import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  checkGrounding,
  createPipeline,
  createWhoKnew,
  fixturesRoot,
  llmFixturesDir,
  loadConfig,
  loadNoteFixtures,
  type Move,
  type Note,
  noteSchema,
  readManifest,
  whoKnewPageSchema,
  whoKnewViewSchema,
} from '@angler-movers/core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guard } from './result.ts';
import { createMcpServer, createReadOnlyMcpServer } from './server.ts';

const MAIN = join(import.meta.dirname, '..', 'main.ts');

let dataDir: string;
beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'movers-mcp-'));
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(dataDir, { recursive: true, force: true });
});

/** The token the demo mode has recorded, read from the fixtures instead of typed here. */
async function recordedMint(config: ReturnType<typeof loadConfig>): Promise<string> {
  const [first] = await loadNoteFixtures(llmFixturesDir(config));
  if (!first) throw new Error('No recorded fixture to test with.');
  return first.move.token.mint;
}

function textOf(result: Awaited<ReturnType<Client['callTool']>>): string {
  const [block] = result.content as { type: string; text: string }[];
  return block?.text ?? '';
}

describe('MCP server over an in-memory transport', () => {
  const env = () => ({ MOVERS_DATA_DIR: dataDir, DEMO_MODE: 'true' });

  async function connect() {
    const config = loadConfig(env());
    const server = createMcpServer(
      config,
      createPipeline(config),
      createWhoKnew(config),
      () => undefined,
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    return { client, config, mint: await recordedMint(config) };
  }

  it('answers who_knew with the stored notes of the recorded event, valid against the output schema, and a normal answer, not an error, for an id with no note', async () => {
    const { client, config } = await connect();
    const recorded = (await readManifest(fixturesRoot(config))).whoknew;
    const result = await client.callTool({
      name: 'who_knew',
      arguments: { query: String(recorded?.newsId) },
    });
    expect(result.isError).toBeFalsy();
    const { notes } = result.structuredContent as { notes: unknown[] };
    const parsed = notes.map((note) => whoKnewViewSchema.parse(note));
    expect(parsed.map((note) => note.token.mint)).toEqual([recorded?.mint]);
    // The verdict an agent quotes, with its figures filled in, and the page of the note.
    expect(parsed[0]?.verdict).toMatchObject({
      label: expect.any(String),
      covered: expect.any(Boolean),
    });
    expect(parsed[0]?.verdict?.text).not.toMatch(/\{e\d+\}/);
    // Figures at the precision a page shows: cents and two decimals of a percent, never a long float.
    for (const figure of [parsed[0]?.verdict?.bought, parsed[0]?.verdict?.priceAfterPct]) {
      if (typeof figure === 'number') expect(Number(figure.toFixed(2))).toBe(figure);
    }
    expect(parsed[0]?.path).toBe(`/who-knew/${parsed[0]?.id}`);

    const listed = await client.callTool({
      name: 'list_who_knew',
      arguments: { sort: 'strongest', limit: 5 },
    });
    expect(listed.isError).toBeFalsy();
    const page = whoKnewPageSchema.parse(listed.structuredContent);
    expect(page.notes.map((note) => note.id)).toContain(parsed[0]?.id);
    expect(page.notes[0]?.verdict?.text).toBe(parsed[0]?.verdict?.text);
    const none = await client.callTool({
      name: 'list_who_knew',
      arguments: { label: 'unusual-selling', token: 'NO-SUCH-TOKEN' },
    });
    expect(whoKnewPageSchema.parse(none.structuredContent)).toEqual({ notes: [], total: 0 });

    // The text is short: the verdict, a table and the numbered sources; the structured result holds every figure.
    expect(textOf(result)).not.toContain('](https://');
    expect(textOf(result)).toMatch(/\nSources\n {2}\[1\] /);
    expect(textOf(result).length).toBeLessThan(3_000);

    const missing = await client.callTool({ name: 'who_knew', arguments: { query: '1' } });
    expect(missing.isError).toBeFalsy();
    expect(missing.structuredContent).toEqual({ notes: [] });
    expect(textOf(missing)).toContain('No stored Who knew note for 1.');
  });

  it('refuses a token longer than any symbol or mint', async () => {
    const { client } = await connect();
    const result = await client.callTool({
      name: 'explain_token',
      arguments: { token: 'x'.repeat(1000) },
    });
    expect(result.isError).toBe(true);
  });

  it('explains a token with a grounded note, then lists and reads it back', async () => {
    const { client, mint } = await connect();
    const explained = await client.callTool({ name: 'explain_token', arguments: { token: mint } });
    expect(explained.isError).toBeFalsy();
    const note: Note = noteSchema.parse(
      (explained.structuredContent as { note: unknown } | undefined)?.note,
    );
    expect(checkGrounding(note.draft, note.evidence).ok).toBe(true);
    expect(note.demo).toBe(true);
    // The text is the terminal layout: plain figures and numbered sources with their URLs.
    expect(textOf(explained)).not.toContain('](https://');
    expect(textOf(explained)).toMatch(/\nSources\n {2}\[1\] .+: https:\/\//);
    expect(textOf(explained)).toContain('Powered by CoinGecko API');
    const linked = await client.callTool({
      name: 'explain_token',
      arguments: { token: mint, markdown: true },
    });
    expect(textOf(linked)).toContain('](https://');

    const listed = await client.callTool({ name: 'list_move_notes', arguments: {} });
    expect(textOf(listed)).toContain(note.id);
    expect(textOf(listed)).toContain(note.move.token.mint);

    const read = await client.callTool({ name: 'get_move_note', arguments: { id: note.id } });
    expect(read.structuredContent).toEqual({
      note: { ...note, path: `/notes/${note.id}`, newsSplit: [] },
    });
    expect(textOf(read)).toBe(textOf(explained));
    const old = await client.callTool({ name: 'get_note', arguments: { id: note.id } });
    expect(old.structuredContent).toEqual(read.structuredContent);
  });

  it('gives get_evidence the same evidence the note cites', async () => {
    const { client, mint } = await connect();
    const explained = await client.callTool({ name: 'explain_token', arguments: { token: mint } });
    const { note } = explained.structuredContent as { note: Note };
    const evidence = await client.callTool({ name: 'get_evidence', arguments: { token: mint } });
    expect(evidence.structuredContent).toMatchObject({ evidence: note.evidence });
    expect(textOf(evidence)).toContain('Powered by CoinGecko API');
  });

  it('does not mark moves as seen when it detects them', async () => {
    const { client, config } = await connect();
    const first = await client.callTool({ name: 'detect_moves', arguments: {} });
    const second = await client.callTool({ name: 'detect_moves', arguments: {} });
    expect(first.isError).toBeFalsy();
    const reported = (result: typeof first) =>
      (result.structuredContent as { moves: Move[] }).moves.map(
        (m) => `${m.token.mint} ${m.window}`,
      );
    expect(reported(first).length).toBeGreaterThan(0);
    expect(textOf(first)).toContain('Demo mode: only the recorded tokens are listed');
    // Every listed move can be explained: a client that follows the list never meets the demo refusal.
    const recorded = new Set(
      (await readManifest(fixturesRoot(config))).tokens.map((token) => token.mint),
    );
    for (const move of (first.structuredContent as { moves: Move[] }).moves) {
      expect(recorded.has(move.token.mint)).toBe(true);
    }
    // A user can pass a listed token to explain_token only with its mint.
    const [listed] = (first.structuredContent as { moves: Move[] }).moves;
    expect(textOf(first)).toContain(listed?.token.mint);
    expect(reported(second)).toEqual(reported(first));
    expect(existsSync(join(config.dataDir, config.detector.seenFile))).toBe(false);
  });

  it('says that a repeated explain returned the stored note, with its time', async () => {
    const { client, mint } = await connect();
    const first = await client.callTool({ name: 'explain_token', arguments: { token: mint } });
    const second = await client.callTool({ name: 'explain_token', arguments: { token: mint } });
    expect(textOf(first)).not.toContain('Stored note');
    expect(textOf(second)).toMatch(
      /^Stored note [0-9a-f-]{36} from \d{1,2} \w{3} \d{4}, \d\d:\d\d UTC/,
    );
  });

  it('analyses a news id that has no stored note, as the CLI does, instead of answering not found', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        id: 1243000,
        url: 'https://example.com/1243000',
        title: 'A press release',
        coins: [],
        importance_score: 5,
        published_at: '2026-12-08T11:29:31Z',
        ingested_at: '2026-12-08T11:30:10Z',
      }),
    );
    const liveConfig = loadConfig({
      DEMO_MODE: 'false',
      MOVERS_DATA_DIR: dataDir,
      COINGECKO_API_KEY: 'cg-test',
      ANGLER_API_KEY: 'angler-test',
      LLM_API_KEY: 'x',
      LLM_MODEL: 'x',
    });
    const server = createMcpServer(
      liveConfig,
      createPipeline(liveConfig),
      createWhoKnew(liveConfig),
      () => undefined,
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    const result = await client.callTool({ name: 'who_knew', arguments: { query: '1243000' } });
    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain('is tagged with no coin');
  });

  it('answers a failure with one line and an error flag, not a protocol error', async () => {
    const { client } = await connect();
    const result = await client.callTool({ name: 'get_note', arguments: { id: 'no-such-note' } });
    expect(result.isError).toBe(true);
    expect(textOf(result).split('\n')).toHaveLength(1);
    expect(textOf(result)).toContain('no-such-note');
  });
});

describe('guard', () => {
  it('hides a secret and the stack of a thrown error', async () => {
    const run = guard(['s3cret'], async () => {
      throw new Error('call with key s3cret failed\n    at somewhere (file.ts:1:1)');
    });
    expect(await run(undefined)).toEqual({
      content: [{ type: 'text', text: 'movers: call with key [redacted] failed' }],
      isError: true,
    });
  });
});

describe('the read-only MCP server of the HTTP endpoint', () => {
  it('lists only the store tools and calls no outside service, also in live mode for a token with no note', async () => {
    const outside = vi.fn(async () => {
      throw new Error('no outside call is allowed');
    });
    vi.stubGlobal('fetch', outside);
    const config = loadConfig({
      MOVERS_DATA_DIR: dataDir,
      DEMO_MODE: 'false',
      COINGECKO_API_KEY: 'test-key',
      ANGLER_API_KEY: 'test-key',
      LLM_API_KEY: 'test-key',
      LLM_MODEL: 'test-model',
    });
    const server = createReadOnlyMcpServer(config, undefined, () => undefined);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);

    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'get_move_note',
      'list_move_notes',
      'list_who_knew',
      'repeat_early_buyers',
      'who_knew',
    ]);
    for (const query of ['BONK', '1335965']) {
      const result = await client.callTool({ name: 'who_knew', arguments: { query } });
      expect(result.isError).toBeFalsy();
      expect(textOf(result)).toBe(`No stored Who knew note for ${query}.`);
    }
    await client.callTool({ name: 'list_who_knew', arguments: {} });
    await client.callTool({ name: 'list_move_notes', arguments: {} });
    await client.callTool({ name: 'repeat_early_buyers', arguments: {} });
    expect(outside).not.toHaveBeenCalled();
  });
});

/**
 * The test waits on events: the child's initialize answer, the tool result, the child's exit. Booting the child
 * (Node loads the CLI and core) is CPU-bound, about 0.6 s alone and over 4 s on a loaded machine, so the 5 s
 * default of the runner is the only limit it can reach. A child that hangs still fails at the client's own
 * 60 s request timeout, so this budget does not hide a stuck process.
 */
const PROCESS_TEST_TIMEOUT_MS = 60_000;

describe('movers mcp as a process', () => {
  it('speaks only the protocol on stdout and stops when the client leaves', {
    timeout: PROCESS_TEST_TIMEOUT_MS,
  }, async () => {
    const config = loadConfig({});
    const mint = await recordedMint(config);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [MAIN, 'mcp'],
      env: { MOVERS_DATA_DIR: dataDir, DEMO_MODE: 'true' },
      stderr: 'ignore',
    });
    // A stray line on stdout is not valid JSON-RPC: the transport reports it here.
    const stray: Error[] = [];
    transport.onerror = (error) => void stray.push(error);
    const client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(transport);
    try {
      const result = await client.callTool({ name: 'explain_token', arguments: { token: mint } });
      expect(result.isError).toBeFalsy();
    } finally {
      await client.close();
    }
    expect(stray).toEqual([]);
  });
});

describe('the version an MCP client reads', () => {
  it('is the commit of the build, as the health and OpenAPI routes give it, else the package version', async () => {
    const { serverVersion } = await import('./server.ts');
    expect(serverVersion({ commit: '3267a54a846b07440684866b3fbc1bbc23178f14' })).toBe(
      '3267a54a846b07440684866b3fbc1bbc23178f14',
    );
    expect(serverVersion({ commit: 'unknown' })).toMatch(/^\d+\.\d+\.\d+/);
  });
});
