import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkGrounding, type Note, noteSchema } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { cleanEnv, dataDir, movers, recordedTokens } from './support.ts';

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

/** What is left of the printed note once its links are removed: no numeral may be left. */
function textOutsideLinks(stdout: string): string {
  return stdout
    .split('\n')
    .filter((line) => !line.startsWith('Stored as note'))
    .join('\n')
    .replace(/\[[^\]]*\]\([^)]*\)/g, '');
}

describe('movers explain, from a clean environment', () => {
  it.each(tokens.map((token) => [token.symbol]))(
    'writes a grounded note for %s with a link behind every figure',
    async (symbol) => {
      const dir = await dataDir();
      const result = await movers(['explain', symbol], cleanEnv({ MOVERS_DATA_DIR: dir }));

      expect(result.code, result.stderr).toBe(0);
      expect(result.stdout).toContain('](https://');
      expect(result.stdout).toContain('Powered by CoinGecko API');
      expect(textOutsideLinks(result.stdout)).not.toMatch(/\p{N}/u);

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
    expect(result.stdout).toMatch(/^grade: [1-9]\d* graded, /m);
  });
});

describe('movers whoknew watch', () => {
  it('prints each recorded news item that names a Solana token, and says why it skipped the others', async () => {
    const result = await movers(
      ['whoknew', 'watch'],
      cleanEnv({ MOVERS_DATA_DIR: await dataDir() }),
    );
    expect(result.code, result.stderr).toBe(0);
    const lines = result.stdout.split('\n').filter(Boolean);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toMatch(/ {2}https:\/\/\S+$/);
    expect(result.stderr).toMatch(/skipped/);
  });
});
