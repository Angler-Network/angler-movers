import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { checkGrounding, type Note, noteSchema } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import {
  cleanEnv,
  dataDir,
  movers,
  recordedTokens,
  recordedWhoKnew,
  repo,
  withoutLinks,
} from './support.ts';

const tokens = await recordedTokens();

async function storedNotes(dir: string): Promise<Note[]> {
  const files = await readdir(join(dir, 'notes'));
  return Promise.all(
    files.map(async (file) =>
      noteSchema.parse(JSON.parse(await readFile(join(dir, 'notes', file), 'utf8'))),
    ),
  );
}

/** A note is grounded when the check passes and each figure's evidence has a source a reader can open. */
function expectGrounded(note: Note) {
  expect(checkGrounding(note.draft, note.evidence)).toEqual({ ok: true });
  for (const item of note.evidence) expect(item.source.url, item.id).toMatch(/^https:\/\//);
}

describe('npm run demo, the first command of the README', () => {
  it('prints the Who knew note of the recorded event with no key and no `.env`', async () => {
    const event = await recordedWhoKnew();
    const { stdout, stderr } = await promisify(execFile)('npm', ['run', 'demo'], {
      env: cleanEnv({ MOVERS_DATA_DIR: await dataDir() }),
      cwd: repo,
      timeout: 60_000,
    });

    expect(stdout, stderr).toContain(`**[${event.symbol}](https://`);
    expect(stdout).toContain('Buyer before publication');
    expect(stdout).toContain('Powered by CoinGecko API');
    expect(stdout).toContain('(demo mode: recorded data)');
  });
});

describe('movers explain, from a clean environment', () => {
  it.each(tokens.map((token) => [token.symbol]))(
    'writes a grounded note for %s with a link behind every figure',
    async (symbol) => {
      const dir = await dataDir();
      const result = await movers(['explain', symbol], cleanEnv({ MOVERS_DATA_DIR: dir }));

      expect(result.code, result.stderr).toBe(0);
      expect(result.stdout).toContain('](https://');
      expect(result.stdout).toContain('Powered by CoinGecko API');
      expect(
        withoutLinks(result.stdout.replace(/^Stored as note.*$/m, '')),
        'printed note',
      ).not.toMatch(/\p{N}/u);

      const [note, ...rest] = await storedNotes(dir);
      expect(rest).toEqual([]);
      expect(note?.move.token.symbol).toBe(symbol);
      if (note) expectGrounded(note);
    },
  );
});

describe('movers watch --once', () => {
  it('writes a grounded note for each move it finds, and has nothing new on the next pass', async () => {
    const dir = await dataDir();
    const env = cleanEnv({ MOVERS_DATA_DIR: dir });
    const first = await movers(['watch', '--once'], env);
    expect(first.code, first.stderr).toBe(0);

    const notes = await storedNotes(dir);
    expect(notes.length).toBeGreaterThan(0);
    for (const note of notes) {
      expectGrounded(note);
      expect(first.stdout).toContain(note.id);
    }

    const second = await movers(['watch', '--once'], env);
    expect(second.code, second.stderr).toBe(0);
    expect(second.stdout).not.toMatch(/^[0-9a-f-]{36} {2}/m);
    expect(await storedNotes(dir)).toHaveLength(notes.length);
  });
});

describe('movers grade', () => {
  it('grades the recorded notes against the recorded candles and says how many', async () => {
    const result = await movers(['grade'], cleanEnv({ MOVERS_DATA_DIR: await dataDir() }));
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/^grade: [1-9]\d* graded\b/m);
  });
});

describe('movers whoknew buyers', () => {
  it('states the windows read and the limits, says plainly that the one recorded event has no repeat wallet, and attributes CoinGecko', async () => {
    const event = await recordedWhoKnew();
    const result = await movers(
      ['whoknew', 'buyers'],
      cleanEnv({ MOVERS_DATA_DIR: await dataDir() }),
    );
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain('does not show who owns a wallet or why it bought');
    expect(result.stdout).toContain('trades range route');
    expect(result.stdout).toContain(`${event.symbol}, news ${event.newsId}`);
    expect(result.stdout).toContain('No wallet is among the largest buyers');
    expect(result.stdout).toContain('Powered by CoinGecko API');
  });
});

describe('movers whoknew active', () => {
  it('says plainly that no wallet is watched in the recorded data, states the limits and attributes CoinGecko', async () => {
    const result = await movers(
      ['whoknew', 'active'],
      cleanEnv({ MOVERS_DATA_DIR: await dataDir() }),
    );
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain('Watched wallets: 0.');
    expect(result.stdout).toContain('Only pools that the agent buffers are read');
    expect(result.stdout).toContain('so no wallet is watched');
    expect(result.stdout).toContain('Powered by CoinGecko API');
  });
});

describe('movers whoknew', () => {
  it('watch prints each recorded news item that names a Solana token, then the note of the recorded event, and says why it skipped the others', async () => {
    const event = await recordedWhoKnew();
    const result = await movers(
      ['whoknew', 'watch'],
      cleanEnv({ MOVERS_DATA_DIR: await dataDir() }),
    );
    expect(result.code, result.stderr).toBe(0);
    const lines = result.stdout.split('\n').filter(Boolean);
    const events = lines.filter((line) => line.startsWith('news arrived: '));
    expect(events.length).toBeGreaterThan(0);
    const notes = lines.filter((line) => !events.includes(line));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain(`note written: ${event.symbol}, news ${event.newsId}`);
    expect(result.stderr).toMatch(/skipped/);
  });

  it('prints the Who knew note of the recorded event: buyers linked to the explorer, the coverage, the limits and the attribution', async () => {
    const event = await recordedWhoKnew();
    const result = await movers(
      ['whoknew', String(event.newsId)],
      cleanEnv({ MOVERS_DATA_DIR: await dataDir() }),
    );
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).toContain('Buyer before publication');
    expect(result.stdout).toContain('](https://solscan.io/account/');
    expect(result.stdout).toContain('covers the whole window');
    expect(result.stdout).toContain('does not show who owns the wallets or why they traded');
    expect(result.stdout).toContain('Powered by CoinGecko API');

    const none = await movers(['whoknew', '1'], cleanEnv({ MOVERS_DATA_DIR: await dataDir() }));
    expect(none.code).toBe(1);
    expect(none.stderr.trim().split('\n')).toHaveLength(1);
  });
});
