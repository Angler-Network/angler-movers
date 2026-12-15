import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import { boundedAnswer, NOT_READ_YET } from './token-answer.ts';

const NOW = new Date('2026-12-12T12:00:00Z');
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const mint = (letter: string) => letter.repeat(44);

async function configWith(env: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'movers-token-answer-'));
  return loadConfig({ DEMO_MODE: 'true', MOVERS_DATA_DIR: dir, ...env });
}

const reader = (text = 'The feed holds no item.') =>
  vi.fn(async () => ({ text, identity: { symbol: 'AAA', name: 'Triple A' } }));

describe('the live reads of a token page', () => {
  it('keeps the answer of a mint for its time and reads again after it', async () => {
    const config = await configWith({ WHOKNEW_TOKEN_ANSWER_TTL_SEC: '900' });
    const read = reader();
    await boundedAnswer(config, mint('A'), read, NOW);
    const again = await boundedAnswer(config, mint('A'), read, at(5));
    expect(read).toHaveBeenCalledTimes(1);
    expect(again.identity?.symbol).toBe('AAA');
    await boundedAnswer(config, mint('A'), read, at(20));
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('stops at the reads of the hour for all mints, says it was not read yet, and goes on an hour later', async () => {
    const config = await configWith({ WHOKNEW_TOKEN_READS_PER_HOUR: '2' });
    const read = reader();
    await boundedAnswer(config, mint('A'), read, NOW);
    await boundedAnswer(config, mint('B'), read, at(1));
    const past = await boundedAnswer(config, mint('C'), read, at(2));
    expect(past).toEqual({ text: NOT_READ_YET });
    expect(read).toHaveBeenCalledTimes(2);
    // A mint already answered is still answered from the store.
    expect((await boundedAnswer(config, mint('A'), read, at(3))).identity?.symbol).toBe('AAA');
    await boundedAnswer(config, mint('C'), read, at(65));
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('does not keep an answer for a read that failed, and counts the read', async () => {
    const config = await configWith({ WHOKNEW_TOKEN_READS_PER_HOUR: '5' });
    const failing = vi.fn(async () => {
      throw new Error('down');
    });
    const first = await boundedAnswer(config, mint('A'), failing, NOW);
    expect(first.text).toContain('could not be checked');
    const next = reader();
    await boundedAnswer(config, mint('A'), next, at(1));
    expect(next).toHaveBeenCalledTimes(1);
  });
});
