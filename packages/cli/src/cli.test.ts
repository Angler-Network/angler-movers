import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixturesRoot, loadConfig, readManifest } from '@angler-movers/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCommand, UsageError } from './args.ts';
import { eventLine } from './commands/whoknew.ts';
import { errorLine } from './errors.ts';
import { run } from './run.ts';

const manifest = await readManifest(fixturesRoot(loadConfig({})));
const [recorded] = manifest.tokens;
if (!recorded || !manifest.wallet) throw new Error('the fixture manifest lists no token or wallet');

describe('parseCommand', () => {
  it('reads each command with its arguments', () => {
    expect(parseCommand(['explain', 'ABC'])).toEqual({ name: 'explain', query: 'ABC' });
    expect(parseCommand(['watch', '--once'])).toEqual({ name: 'watch', once: true });
    expect(parseCommand(['post', 'abc', '--to', 'discord'])).toEqual({
      name: 'post',
      noteId: 'abc',
      to: 'discord',
    });
    expect(parseCommand(['follow', 'abc'])).toEqual({ name: 'follow', wallet: 'abc' });
    expect(parseCommand(['whoknew', 'watch'])).toEqual({ name: 'whoknew-watch' });
    expect(parseCommand(['grade'])).toEqual({ name: 'grade' });
    expect(parseCommand([])).toEqual({ name: 'help' });
  });

  it('refuses a bad line with a usage error', () => {
    expect(() => parseCommand(['explain'])).toThrow(UsageError);
    expect(() => parseCommand(['follow'])).toThrow(UsageError);
    expect(() => parseCommand(['post', 'abc'])).toThrow(UsageError);
    expect(() => parseCommand(['post', 'abc', '--to', 'slack'])).toThrow(UsageError);
    expect(() => parseCommand(['whoknew'])).toThrow(UsageError);
    expect(() => parseCommand(['whoknew', 'stop'])).toThrow(UsageError);
    expect(() => parseCommand(['nope'])).toThrow(UsageError);
    expect(() => parseCommand(['notes', '--bogus'])).toThrow(UsageError);
  });
});

describe('eventLine', () => {
  it('strips control characters from the title and the URL', () => {
    const line = eventLine({
      newsId: 1,
      title: 'a\u001b[31mred',
      url: 'https://example.com/\u001b]0;x\u0007',
      publishedAt: '2026-12-08T10:00:00Z',
      mint: 'M',
      symbol: 'S',
    });
    expect(line).not.toMatch(/\p{Cc}/u);
  });
});

describe('errorLine', () => {
  it('prints one line without a stack and without a secret', () => {
    const error = new Error('call to https://x.test/?key=s3cret failed\n    at stack line');
    expect(errorLine(error, ['s3cret'])).toBe(
      'movers: call to https://x.test/?key=[redacted] failed',
    );
  });
});

describe('movers in demo mode', () => {
  let dataDir: string;
  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'movers-cli-'));
    vi.stubEnv('MOVERS_DATA_DIR', dataDir);
    vi.stubEnv('DEMO_MODE', 'true');
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dataDir, { recursive: true, force: true });
  });

  async function movers(...argv: string[]) {
    const out: string[] = [];
    const err: string[] = [];
    const code = await run(
      argv,
      { out: (t) => out.push(t), err: (t) => err.push(t) },
      new AbortController().signal,
    );
    return { code, out: out.join('\n'), err: err.join('\n') };
  }

  it('explains a token, stores the note and lists it', async () => {
    const explained = await movers('explain', recorded.mint);
    expect(explained.code).toBe(0);
    expect(explained.out).toContain('](https://');
    expect(explained.out).toContain('Powered by CoinGecko API');

    const listed = await movers('notes');
    expect(listed.out).toContain(recorded.symbol);
    expect(listed.out).toContain((explained.out.match(/note ([0-9a-f-]{36})/) ?? [])[1]);
  });

  it('replays the recorded news as events and says why a tag was skipped', async () => {
    const watched = await movers('whoknew', 'watch');
    expect(watched.code).toBe(0);
    const lines = watched.out.split('\n');
    expect(watched.out).not.toBe('');
    for (const line of lines)
      expect(line).toMatch(
        /^\d{4}-\d\d-\d\dT[\d:]+Z {2}\S+ {2}[1-9A-HJ-NP-Za-km-z]{32,44} {2}news \d+ {2}.+ {2}https:\/\//,
      );
    expect(watched.err).toMatch(/skipped/);
  });

  it('fails with one line when the token is unknown', async () => {
    const result = await movers('explain', 'NOPE');
    expect(result.code).toBe(1);
    expect(result.err.split('\n')).toHaveLength(1);
    expect(result.err).toMatch(/^movers: /);
  });

  it('says a channel is not set up instead of posting', async () => {
    const { out } = await movers('explain', recorded.mint);
    const id = (out.match(/note ([0-9a-f-]{36})/) ?? [])[1] ?? '';
    const result = await movers('post', id, '--to', 'telegram');
    expect(result.code).toBe(1);
    expect(result.err).toContain('telegram is not set up');
  });

  it('follows the recorded wallet and keeps its coins in the data dir', async () => {
    const wallet = manifest.wallet ?? '';
    const result = await movers('follow', wallet);
    expect(result.code).toBe(0);
    expect(result.out).toMatch(/Following \d+ tokens?|Nothing to follow/);
    expect(result.out).toContain('Powered by CoinGecko API');
    expect(await readFile(join(dataDir, 'followed-wallets.json'), 'utf8')).toContain(wallet);
  });

  it('fails with one line for a bad address, and names the recorded wallet in demo mode', async () => {
    const bad = await movers('follow', 'hello');
    expect(bad.code).toBe(1);
    expect(bad.err).toBe('movers: Not a Solana wallet address');
    const unknown = await movers('follow', '2'.repeat(44));
    expect(unknown.code).toBe(1);
    expect(unknown.err).toContain(
      `Demo mode can follow only a recorded wallet: ${(manifest.wallet ?? '').slice(0, 7)}`,
    );
    expect(unknown.err.split('\n')).toHaveLength(1);
  });
});
