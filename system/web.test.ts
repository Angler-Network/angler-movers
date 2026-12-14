import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  apiGradesSchema,
  apiMoveNoteSchema,
  apiMovesPageSchema,
  apiWalletsSchema,
  apiWhoKnewNoteSchema,
  apiWhoKnewPageSchema,
  evidenceById,
  formatValue,
  noteFixtureSchema,
  splitPlaceholders,
  toPlainText,
  whoKnewPageSchema,
} from '@angler-movers/core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cleanEnv,
  FIXTURES,
  recordedTokens,
  recordedWhoKnew,
  repo,
  visibleText,
  withoutLinks,
} from './support.ts';

const web = join(repo, 'apps/web');
const tokens = await recordedTokens();
const event = await recordedWhoKnew();
const ATTRIBUTION = 'Powered by CoinGecko API';

type Visit = { symbol: string; headline: string } | undefined;

/** What each route must show a visitor, as text. A route found in `app/` with no entry here fails the suite. */
const expected: Record<string, (visit: Visit) => string[]> = {
  // The recording holds no wallet that bought before two news items, so no transaction page exists: the 404 test visits it.
  '/who-knew/tx/[signature]': () => [],
  '/': () => [
    'Moving now',
    'recorded data, no agent is running',
    ...tokens.map((token) => token.symbol),
    ATTRIBUTION,
  ],
  '/ask': () => ['Why did this token move?', 'A symbol or a Solana mint', ATTRIBUTION],
  '/grades': () => [
    'Track record',
    'We grade every call',
    'Held-out backtest',
    'Live graded notes',
    'Too small a sample to rate',
    'Direction is not published',
    'The live graded notes were written from',
    // The held-out rate with the two decimals a note states it with.
    '57.63%',
  ],
  '/alerts': () => [
    'Telegram alerts',
    'What you get',
    '/watch <token>',
    'What the bot answers to /start',
    'No bot on this instance',
  ],
  '/grades/method': () => [
    'Method',
    'only when it beats the best simple guess; each result below says whether it does',
    'Held-out backtest on moves the model had not seen',
    'The live graded notes were written from',
    'graded, newest first',
    '57.63%',
    'probably between 54.53% and 60.68%',
    'the hour 28.79% or more',
  ],
  '/run': () => [
    'Watch the agent work',
    'Recorded run',
    'not a live replay',
    'Time from detection to note: not recorded',
  ],
  '/token': () => ['Token', 'Type a symbol or paste a mint', ATTRIBUTION],
  '/token/[mint]': () => [event.symbol, 'Before the news', ATTRIBUTION],
  '/who-knew': () => [
    'Who knew?',
    event.symbol,
    'Published',
    // A median of price changes, not a price.
    'Median price change in the hour after',
    ATTRIBUTION,
  ],
  '/who-knew/buyers': () => [
    'Repeat early buyers',
    'does not show who owns a wallet or why it bought',
    'trades range route',
    'How the list is made',
    'No wallet is among the largest buyers before the publication of two news items',
    event.symbol,
    ATTRIBUTION,
  ],
  '/who-knew/active': () => [
    'Early buyers are active',
    'Watched wallets: 0',
    'Only pools that the agent buffers are read',
    'does not show who owns a wallet or why it traded',
    'keeps no trade buffer',
    ATTRIBUTION,
  ],
  '/who-knew/[id]': () => [
    event.symbol,
    'Buyers before publication',
    'Audit trail',
    'does not show who owns the wallets or why they traded',
    'Data (',
    ATTRIBUTION,
  ],
  '/notes/[id]': (visit) => [
    visit?.symbol ?? '',
    visit?.headline ?? '',
    'Time from detection to note: not recorded',
    'exchange and multisig accounts still counted',
    'Data behind the note',
    ATTRIBUTION,
  ],
};

/** The routes of the app, read from its page files: a new page is found without code here. */
async function routes(): Promise<string[]> {
  const files = await readdir(join(web, 'app'), { recursive: true });
  return files
    .filter((file) => /(^|\/)page\.(tsx|ts|jsx|js|mdx)$/.test(file))
    .map((file) => {
      const folders = file.split('/').slice(0, -1);
      return `/${folders.filter((folder) => !/^\(.*\)$/.test(folder)).join('/')}`;
    })
    .sort();
}

/** The headline and the figures of the recorded note, as the page must show them. */
async function recordedNote(mint: string) {
  const { move, evidence, draft } = noteFixtureSchema.parse(
    JSON.parse(await readFile(join(FIXTURES, 'llm', `${mint}.json`), 'utf8')),
  );
  const byId = evidenceById(evidence);
  const figures = splitPlaceholders(draft.headline, byId).flatMap((segment) =>
    segment.kind === 'figure' ? [formatValue(segment.evidence)] : [],
  );
  return {
    symbol: move.token.symbol,
    headline: toPlainText(draft.headline, byId),
    figures,
  };
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return typeof address === 'object' && address ? address.port : 0;
}

let server: ChildProcess;
let base: string;
let dataDir: string;
const output: string[] = [];

const stopped = () => server.exitCode !== null || server.signalCode !== null;
const killServer = () => {
  if (server && !stopped()) server.kill('SIGKILL');
};

beforeAll(async () => {
  if (!existsSync(join(web, '.next'))) {
    throw new Error('No production build: run `npm run build -w apps/web` first.');
  }
  // An empty data directory, so notes stored on this machine cannot hide the recorded ones.
  dataDir = await mkdtemp(join(tmpdir(), 'movers-system-web-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  // The `next` binary itself, not `npm run start`: that script reads a `.env` file, and no key may reach it.
  server = spawn(
    process.execPath,
    [join(repo, 'node_modules/next/dist/bin/next'), 'start', '-p', String(port), '-H', '127.0.0.1'],
    {
      cwd: web,
      env: cleanEnv({ NODE_ENV: 'production', MOVERS_DATA_DIR: dataDir }),
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  // An aborted run must not leave the server behind.
  process.once('exit', killServer);
  for (const stream of [server.stdout, server.stderr]) {
    stream?.on('data', (chunk) => output.push(String(chunk)));
  }

  const deadline = Date.now() + 60_000;
  for (;;) {
    if (stopped()) throw new Error(`next start exited:\n${output.join('')}`);
    if (
      await fetch(base).then(
        (response) => response.ok,
        () => false,
      )
    ) {
      return;
    }
    if (Date.now() > deadline) throw new Error(`next start gave no answer:\n${output.join('')}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
});

afterAll(async () => {
  if (server && !stopped()) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    server.kill('SIGTERM');
    const timer = setTimeout(killServer, 5_000);
    await exited;
    clearTimeout(timer);
  }
  process.off('exit', killServer);
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

async function page(path: string) {
  const response = await fetch(`${base}${path}`);
  return { status: response.status, html: await response.text() };
}

describe('next start on the production build, with no key in the environment', () => {
  it('answers 200 on every route, with what a visitor reads and the CoinGecko attribution', async () => {
    const found = await routes();
    expect(found.length).toBeGreaterThan(0);
    for (const route of found) {
      const check = expected[route];
      if (!check) throw new Error(`${route} has no expected content: add it to \`expected\``);
      const visits =
        route === '/who-knew/tx/[signature]'
          ? []
          : route === '/who-knew/[id]'
            ? [{ path: `/who-knew/${event.newsId}-${event.mint}`, note: undefined }]
            : route === '/token/[mint]'
              ? [{ path: `/token/${event.mint}`, note: undefined }]
              : route.includes('[id]')
                ? await Promise.all(
                    tokens.map(async ({ mint }) => ({
                      path: route.replace('[id]', mint),
                      note: await recordedNote(mint),
                    })),
                  )
                : [{ path: route, note: undefined }];
      for (const { path, note } of visits) {
        const { status, html } = await page(path);
        expect(status, path).toBe(200);
        const text = visibleText(html);
        for (const shown of check(note)) expect(text, `${path} shows ${shown}`).toContain(shown);
      }
    }
  });

  it('shows each figure of a note headline as a link to its source, and no other numeral in the note text', async () => {
    for (const { mint } of tokens) {
      const note = await recordedNote(mint);
      const { html } = await page(`/notes/${mint}`);
      const anchors = [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs)].map(
        ([, href, inner]) => ({ href: href ?? '', text: visibleText(inner ?? '') }),
      );
      for (const figure of note.figures) {
        const link = anchors.find((anchor) => anchor.text === figure);
        expect(link?.href, `${note.symbol}: ${figure} is a link`).toMatch(/^https:\/\//);
      }

      // The note text runs from the headline to the first block that holds other data: news, the holders, then the evidence.
      const start = html.indexOf('<h1');
      const ends = ['>News<', '>Top holders<', 'Data behind the note'].map((marker) =>
        html.indexOf(marker, start),
      );
      const end = html.lastIndexOf('<', Math.min(...ends.filter((index) => index > start)));
      expect(visibleText(withoutLinks(html.slice(start, end))), note.symbol).not.toMatch(/\p{N}/u);
    }
  });

  it('reports health and the build commit on /api/health', async () => {
    const response = await page('/api/health');
    expect(response.status).toBe(200);
    expect(JSON.parse(response.html)).toMatchObject({ status: 'ok', commit: expect.any(String) });
  });

  it('answers each JSON route with data the shared schema parses, and links the pages to it', async () => {
    const json = async (path: string) => {
      const response = await fetch(`${base}${path}`);
      expect(response.status, path).toBe(200);
      expect(response.headers.get('access-control-allow-origin'), path).toBe('*');
      return response.json();
    };
    const list = apiWhoKnewPageSchema.parse(await json('/api/who-knew?sort=strongest&limit=5'));
    const id = `${event.newsId}-${event.mint}`;
    expect(list.notes.map((note) => note.id)).toContain(id);
    const note = apiWhoKnewNoteSchema.parse(await json(`/api/who-knew/${id}`));
    // The split of the move around the publication, from the recorded minute closes.
    expect(note.split).toMatchObject({ kind: 'split' });
    expect((note.split?.beforePct ?? 0) + (note.split?.afterPct ?? 0)).toBeCloseTo(100, 6);
    expect(note.verdict?.text).not.toMatch(/\{e\d+\}/);
    const moves = apiMovesPageSchema.parse(await json('/api/moves?limit=2'));
    expect(moves.notes).toHaveLength(2);
    expect(moves.next).toBe('/api/moves?limit=2&offset=2');
    apiMoveNoteSchema.parse(await json(`/api/moves/${moves.notes[0]?.id}`));
    apiWalletsSchema.parse(await json('/api/wallets'));
    apiGradesSchema.parse(await json('/api/grades'));
    const openapi = (await json('/api/openapi.json')) as { openapi: string; paths: object };
    expect(openapi.openapi).toBe('3.1.0');
    expect(Object.keys(openapi.paths)).toContain('/api/who-knew/{id}');
    const missing = await fetch(`${base}/api/who-knew/no-such-note`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ code: 'not_found', error: expect.any(String) });
    const wrong = await fetch(`${base}/api/who-knew?limit=0`);
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toMatchObject({ code: 'bad_request', error: expect.any(String) });

    const { html } = await page(`/who-knew/${id}`);
    expect(html).toContain(`type="application/json" href="/api/who-knew/${id}"`);
    // Each price of the split says the minute it was read at, not only the day.
    const shown = html.replaceAll('<!-- -->', '');
    for (const at of [note.split?.start.at, note.split?.end.at]) {
      expect(shown).toContain(` at ${at?.slice(11, 16)} UTC`);
    }
    const llms = await fetch(`${base}/llms.txt`);
    expect(llms.headers.get('content-type')).toContain('text/plain');
    const llmsText = await llms.text();
    expect(llmsText).toMatch(/^# Angler Movers/);
    expect(llmsText).toContain('/api/openapi.json');
    expect(llmsText).toContain('docs/agents.md');
    expect(llmsText).toMatch(/https?:\/\/\S+\/mcp \(Streamable HTTP\)/);
    const sitemap = await (await fetch(`${base}/sitemap.xml`)).text();
    expect(sitemap).toContain(`/who-knew/${id}</loc>`);
    expect(sitemap).toContain('/who-knew/active</loc>');
    const robots = await fetch(`${base}/robots.txt`);
    expect(robots.status).toBe(200);
    const robotsText = await robots.text();
    expect(robotsText).toContain('Allow: /');
    expect(robotsText).toMatch(/Sitemap: https?:\/\/\S+\/sitemap\.xml/);
  });

  it('serves only the read-only MCP tools over HTTP, each valid against its output schema', async () => {
    const client = new Client({ name: 'system-test', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'get_move_note',
      'list_move_notes',
      'list_who_knew',
      'repeat_early_buyers',
      'who_knew',
    ]);
    const id = `${event.newsId}-${event.mint}`;
    const listed = await client.callTool({ name: 'list_who_knew', arguments: { limit: 3 } });
    expect(listed.isError).toBeFalsy();
    expect(whoKnewPageSchema.parse(listed.structuredContent).notes.map((n) => n.id)).toContain(id);
    const one = await client.callTool({
      name: 'who_knew',
      arguments: { query: String(event.newsId) },
    });
    expect(one.isError).toBeFalsy();
    // The MCP note carries the same split figures as the JSON route.
    const [viaMcp] = (one.structuredContent as { notes: { split?: unknown }[] }).notes;
    const viaJson = (await (await fetch(`${base}/api/who-knew/${id}`)).json()) as {
      split?: unknown;
    };
    expect(viaMcp?.split).toEqual(viaJson.split);
    const missing = await client.callTool({ name: 'who_knew', arguments: { query: '1' } });
    expect(missing.isError).toBeFalsy();
    expect(missing.structuredContent).toEqual({ notes: [] });
    const moves = await client.callTool({ name: 'list_move_notes', arguments: {} });
    const [first] = (moves.structuredContent as { notes: { id: string }[] }).notes;
    const read = await client.callTool({ name: 'get_move_note', arguments: { id: first?.id } });
    expect(read.isError).toBeFalsy();
    const buyers = await client.callTool({ name: 'repeat_early_buyers', arguments: {} });
    expect(buyers.isError).toBeFalsy();
    await client.close();
  });

  it('shows the steps of the agent: in demo mode, those of the latest recorded note', async () => {
    const response = await fetch(`${base}/api/agent`);
    expect(response.status).toBe(200);
    const view = (await response.json()) as {
      fromNotes: boolean;
      demo: boolean;
      finished: { steps: { key: string }[] }[];
    };
    expect(view).toMatchObject({ fromNotes: true, demo: true });
    expect(view.finished[0]?.steps.map((step) => step.key)).toEqual([
      'found',
      'news',
      'evidence',
      'note',
      'grade',
    ]);
    const { html } = await page('/');
    expect(html).toContain('The agent now');
    expect(html).toContain('Demo mode: no agent runs here.');
  });

  it('answers 404 for a note that does not exist', async () => {
    expect((await page('/notes/no-such-note')).status).toBe(404);
    expect((await page('/who-knew/no-such-note')).status).toBe(404);
    expect((await page('/who-knew/tx/no-such-transaction')).status).toBe(404);
  });
});
