import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanEnv, recordedTokens, repo } from './support.ts';

const web = join(repo, 'apps/web');
const tokens = await recordedTokens();
const ATTRIBUTION = 'Powered by CoinGecko API';

/** What each route must show a visitor. A route found in `app/` with no entry here fails the suite. */
const expected: Record<string, (token?: { symbol: string }) => string[]> = {
  '/': () => ['Latest moves', ...tokens.map((token) => token.symbol), ATTRIBUTION],
  '/grades': () => ['Track record', 'Hit rate', 'Method'],
  '/notes/[id]': (token) => [
    token?.symbol ?? '',
    'Data behind the note',
    'href="https://',
    ATTRIBUTION,
  ],
};

/** The routes of the app, read from its `page.tsx` files: a new page is found without code here. */
async function routes(): Promise<string[]> {
  const files = await readdir(join(web, 'app'), { recursive: true });
  return files
    .filter((file) => file.endsWith('page.tsx'))
    .map((file) => `/${relative('.', file).replace(/\/?page\.tsx$/, '')}`)
    .sort();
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
const output: string[] = [];

beforeAll(async () => {
  if (!existsSync(join(web, '.next'))) {
    throw new Error('No production build: run `npm run build -w apps/web` first.');
  }
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  // The `next` binary itself, not `npm run start`: that script reads a `.env` file, and no key may reach it.
  server = spawn(
    process.execPath,
    [join(repo, 'node_modules/next/dist/bin/next'), 'start', '-p', String(port), '-H', '127.0.0.1'],
    { cwd: web, env: cleanEnv({ NODE_ENV: 'production' }), stdio: ['ignore', 'pipe', 'pipe'] },
  );
  for (const stream of [server.stdout, server.stderr])
    stream?.on('data', (c) => output.push(String(c)));

  const deadline = Date.now() + 60_000;
  for (;;) {
    if (server.exitCode !== null) throw new Error(`next start exited:\n${output.join('')}`);
    if (
      await fetch(base).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    if (Date.now() > deadline) throw new Error(`next start gave no answer:\n${output.join('')}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
});

afterAll(async () => {
  if (!server || server.exitCode !== null) return;
  const exited = new Promise((resolve) => server.once('exit', resolve));
  server.kill('SIGTERM');
  const timer = setTimeout(() => server.kill('SIGKILL'), 5_000);
  await exited;
  clearTimeout(timer);
});

async function page(path: string) {
  const response = await fetch(`${base}${path}`);
  return { status: response.status, html: await response.text() };
}

describe('next start on the production build, with no key in the environment', () => {
  it('answers 200 on every route, with what a visitor comes for and the Coingecko attribution', async () => {
    const found = await routes();
    expect(found.length).toBeGreaterThan(0);
    for (const route of found) {
      const check = expected[route];
      if (!check) throw new Error(`${route} has no expected content: add it to \`expected\``);
      const paths = route.includes('[id]')
        ? tokens.map((token) => ({ path: route.replace('[id]', token.mint), token }))
        : [{ path: route, token: undefined }];
      for (const { path, token } of paths) {
        const { status, html } = await page(path);
        expect(status, path).toBe(200);
        for (const text of check(token)) expect(html, `${path} shows ${text}`).toContain(text);
      }
    }
  });

  it('answers 404 for a note that does not exist', async () => {
    expect((await page('/notes/no-such-note')).status).toBe(404);
  });
});
