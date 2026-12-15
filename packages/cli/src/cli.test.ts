import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixturesRoot, loadConfig, readManifest } from '@angler-movers/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCommand, UsageError } from './args.ts';
import { eventLine } from './commands/lines.ts';
import { errorLine } from './errors.ts';
import { fakeChannelServer } from './testing/fake-server.ts';
import { movers } from './testing/helpers.ts';

const manifest = await readManifest(fixturesRoot(loadConfig({})));
const [recorded] = manifest.tokens;
const recordedEvent = manifest.whoknew;
if (!recorded || !manifest.wallet || !recordedEvent)
  throw new Error('the fixture manifest lists no token, wallet or Who knew event');

describe('parseCommand', () => {
  it.each([
    [['explain'], 'explain without a token'],
    [['explain', 'ABC', '--window', '2h'], 'explain in a window that does not exist'],
    [['follow'], 'follow without a wallet'],
    [['post', 'abc'], 'post without a channel'],
    [['post', 'abc', '--to', 'slack'], 'post to an unknown channel'],
    [['whoknew'], 'whoknew without a subcommand'],
    [['whoknew', 'a', 'b'], 'whoknew with two arguments'],
    [['nope'], 'an unknown command'],
    [['notes', '--bogus'], 'an unknown flag'],
  ])('refuses a bad line with a usage error: %j (%s)', (argv) => {
    expect(() => parseCommand(argv)).toThrow(UsageError);
  });

  it('reads the window of an explain', () => {
    expect(parseCommand(['explain', 'ABC', '--window', '6h'])).toEqual({
      name: 'explain',
      query: 'ABC',
      window: '6h',
    });
    expect(parseCommand(['explain', 'ABC'])).toEqual({ name: 'explain', query: 'ABC' });
    expect(parseCommand(['explain', 'ABC', '--force', '--window', '1h'])).toEqual({
      name: 'explain',
      query: 'ABC',
      window: '1h',
      force: true,
    });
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

  it('writes the publication time as the notes do', () => {
    const line = eventLine({
      newsId: 1,
      title: 'Title',
      url: 'https://example.com/a',
      publishedAt: '2026-12-09T04:32:10Z',
      mint: 'M',
      symbol: 'S',
    });
    expect(line).toBe('news arrived: S, news 1, published 9 Dec 2026, 04:32 UTC: Title');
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
    // A developer's own channel settings must never receive a test post.
    for (const name of ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'DISCORD_WEBHOOK_URL']) {
      vi.stubEnv(name, '');
    }
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dataDir, { recursive: true, force: true });
  });

  it('explains a token, stores the note and lists it', async () => {
    const explained = await movers('explain', recorded.mint);
    expect(explained.code).toBe(0);
    expect(explained.out).toContain('](https://');
    expect(explained.out).toContain('Powered by CoinGecko API');

    const listed = await movers('notes');
    expect(listed.out).toContain(recorded.symbol);
    expect(listed.out).toContain(recorded.mint);
    expect(listed.out).toContain((explained.out.match(/note ([0-9a-f-]{36})/) ?? [])[1]);
  });

  it('leaves a note written before the format number out of the list and says so', async () => {
    await movers('explain', recorded.mint);
    const notesDir = join(dataDir, 'notes');
    const [file] = await readdir(notesDir);
    const path = join(notesDir, file ?? '');
    const { format: _, ...unversioned } = JSON.parse(await readFile(path, 'utf8'));
    await writeFile(path, JSON.stringify(unversioned));

    const listed = await movers('notes');
    expect(listed.out).not.toContain(recorded.mint);
    expect(listed.out).toContain('1 older note written by an earlier version is not shown.');
  });

  it('says that a repeated explain returned the stored note, with its time', async () => {
    const first = await movers('explain', recorded.mint);
    expect(first.out).toMatch(/Stored as note [0-9a-f-]{36}/);
    const second = await movers('explain', recorded.mint);
    expect(second.out).toMatch(
      /Stored note [0-9a-f-]{36} from \d{1,2} \w{3} \d{4}, \d\d:\d\d UTC.* not written again\. Run it again with --force/,
    );
    const forced = await movers('explain', recorded.mint, '--force');
    expect(forced.out).toMatch(/Stored as note [0-9a-f-]{36}/);
    expect(forced.out).not.toContain('not written again');
    const ids = (await movers('notes')).out.match(/[0-9a-f-]{36}$/gm) ?? [];
    expect(new Set(ids).size).toBe(2);
  });

  it('replays the recorded news as events and says why a tag was skipped', async () => {
    const watched = await movers('whoknew', 'watch');
    expect(watched.code).toBe(0);
    const eventLine =
      /^news arrived: \S+, news \d+, published \d{1,2} \w{3} \d{4}, \d\d:\d\d UTC: .+/;
    const lines = watched.out.split('\n');
    expect(lines.filter((line) => eventLine.test(line)).length).toBeGreaterThan(0);
    // The one other kind of line is the Who knew note of the recorded event.
    const others = lines.filter((line) => !eventLine.test(line));
    expect(others).toHaveLength(1);
    expect(others[0]).toMatch(
      new RegExp(
        `^note written: ${recordedEvent.symbol}, news ${recordedEvent.newsId}, .*(buyer|trades|data)`,
      ),
    );
    expect(watched.err).toMatch(/^whoknew: skipped \d+ tags \(.+\)/m);
    expect(watched.err).not.toMatch(/news \d+ \S+ skipped:/);
  });

  it('demo prints the Who knew note of the recorded event', async () => {
    const shown = await movers('demo');
    expect(shown.code).toBe(0);
    expect(shown.out).toContain(`**[${recordedEvent.symbol}]`);
    expect(shown.out).toContain('Powered by CoinGecko API');
  });

  it('lists each skipped tag with its reason when MOVERS_VERBOSE is true', async () => {
    vi.stubEnv('MOVERS_VERBOSE', 'true');
    const watched = await movers('whoknew', 'watch');
    expect(watched.err).toMatch(/news \d+ \S+ skipped: /);
  });

  it('watch --once explains each new move once, stores the notes, and a second pass finds nothing', async () => {
    const first = await movers('watch', '--once');
    expect(first.code).toBe(0);
    const noteLines = first.out.split('\n').filter((line) => /^[0-9a-f-]{36} {2}/.test(line));
    expect(noteLines.length).toBeGreaterThan(0);
    const stored = (await movers('notes')).out;
    expect(stored.split('\n')[0]).toMatch(/^Token +When +Mint +Headline +Id$/);
    for (const line of noteLines) expect(stored).toContain(line.split('  ')[0] ?? '');
    // The list reads like the pages: the time in UTC to the minute, the change as a note writes it.
    expect(stored).toMatch(
      /^\S+ [+\-−]\d+(\.\d{1,2})?% \d+h +\d{1,2} \w{3} \d{4}, \d\d:\d\d UTC /m,
    );
    expect(stored).not.toMatch(/\d{4}-\d\d-\d\dT[\d:.]+Z/);

    const second = await movers('watch', '--once');
    expect(second.code).toBe(0);
    expect(second.out).not.toMatch(/^[0-9a-f-]{36} {2}/m);
  });

  it('grade grades the recorded notes, call by call, and says how many', async () => {
    const graded = await movers('grade');
    expect(graded.code).toBe(0);
    const lines = graded.out.split('\n');
    // The summary line is followed by what a grade line means and, in demo mode, by what the candles are.
    expect(lines.at(-2)).toMatch(/^Each line: what the note expected/);
    expect(lines.at(-1)).toMatch(/^Demo mode: the candles are recorded/);
    const count = Number(/^grade: (\d+) graded/.exec(lines.at(-3) ?? '')?.[1]);
    expect(count).toBeGreaterThan(0);
    const gradeLines = lines.filter((line) =>
      /size: [\w ]+, (right|wrong); risk: [\w ]+, (right|wrong)/.test(line),
    );
    expect(gradeLines).toHaveLength(count);
    // The committed models never state a direction: no hit and no miss is claimed for it.
    for (const line of gradeLines) expect(line).toContain('no call to grade');
  });

  describe('with Telegram and Discord answering', () => {
    const BOT_TOKEN = '123456:SECRET-bot-token';
    let answer = { status: 200, body: {} as unknown };
    let channels: Awaited<ReturnType<typeof fakeChannelServer>>;

    beforeEach(async () => {
      answer = { status: 200, body: { ok: true } };
      channels = await fakeChannelServer(() => answer);
      vi.stubEnv('TELEGRAM_BOT_TOKEN', BOT_TOKEN);
      vi.stubEnv('TELEGRAM_CHAT_ID', '-1001');
      vi.stubEnv('TELEGRAM_API_BASE_URL', channels.origin);
      vi.stubEnv('DISCORD_WEBHOOK_URL', `${channels.origin}/api/webhooks/42/SECRET-webhook`);
    });
    afterEach(() => channels.close());

    it('watch --once posts every note to both channels, with its sources and the attribution', async () => {
      const { out } = await movers('watch', '--once');
      const notes = out.split('\n').filter((line) => /^[0-9a-f-]{36} {2}/.test(line)).length;
      expect(notes).toBeGreaterThan(0);

      const telegram = channels.posted.filter((p) => p.url === `/bot${BOT_TOKEN}/sendMessage`);
      const discord = channels.posted.filter((p) => p.url.startsWith('/api/webhooks/42/'));
      expect([telegram.length, discord.length]).toEqual([notes, notes]);
      for (const { body } of telegram) {
        expect(String(body.text)).toContain('<a href="https://');
        expect(String(body.text)).toContain('Powered by CoinGecko API');
      }
      for (const { body } of discord) {
        const [embed] = body.embeds as { description: string; footer: { text: string } }[];
        expect(embed?.description).toContain('](<https://');
        expect(embed?.footer.text).toBe('Powered by CoinGecko API');
      }
    });

    it('watch --once goes on and exits 0 when a channel refuses, naming it without its secret', async () => {
      answer = { status: 500, body: {} };
      const result = await movers('watch', '--once');
      expect(result.code).toBe(0);
      expect(result.err).toContain('watch: telegram failed: HTTP 500');
      expect(result.err).not.toMatch(/SECRET/);
    });

    it('post sends a stored note to the channel and says so; a refusal fails with one line', async () => {
      const { out } = await movers('explain', recorded.mint);
      const id = (out.match(/note ([0-9a-f-]{36})/) ?? [])[1] ?? '';
      const sent = await movers('post', id, '--to', 'discord');
      expect(sent.out).toBe(`Posted note ${id} to discord.`);
      expect(channels.posted).toHaveLength(1);

      answer = { status: 400, body: { ok: false, description: `chat not found ${BOT_TOKEN}` } };
      const refused = await movers('post', id, '--to', 'telegram');
      expect(refused.code).toBe(1);
      expect(refused.err.split('\n')).toHaveLength(1);
      expect(refused.err).toContain('Posting to telegram failed: HTTP 400');
      expect(refused.err).not.toContain(BOT_TOKEN);
    });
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

  it('a malformed channel URL stops a command that posts, naming the variable, and no other', async () => {
    vi.stubEnv('DISCORD_WEBHOOK_URL', 'notaurl');
    expect((await movers('notes')).code).toBe(0);
    const { out } = await movers('explain', recorded.mint);
    const id = (out.match(/note ([0-9a-f-]{36})/) ?? [])[1] ?? '';
    for (const args of [
      ['post', id, '--to', 'discord'],
      ['watch', '--once'],
    ]) {
      const result = await movers(...args);
      expect(result).toMatchObject({
        code: 1,
        err: 'movers: Invalid environment: DISCORD_WEBHOOK_URL: Invalid URL',
      });
    }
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
    expect(bad.err).toBe('movers: hello is not a Solana wallet address');
    const unknown = await movers('follow', '2'.repeat(44));
    expect(unknown.code).toBe(1);
    expect(unknown.err).toContain(
      `Demo mode can follow only a recorded wallet: ${(manifest.wallet ?? '').slice(0, 7)}`,
    );
    expect(unknown.err.split('\n')).toHaveLength(1);
  });
});
