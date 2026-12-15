import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.ts';
import type { Move } from '../data-model.ts';
import { readRunLog, recordRuns } from './log.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'runs-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const move = (symbol: string): Move => ({
  token: { symbol, name: symbol, mint: `${symbol}-mint` },
  trigger: 'gainers_losers',
  changePct: 21.5,
  window: '1h',
  detectedAt: '2026-12-12T12:00:00.000Z',
});

describe('the run log of the move watcher', () => {
  it('records each step with its result, a note and its grade time, and a failure on the step it stopped at', async () => {
    const config = loadConfig({ MOVERS_DATA_DIR: dir });
    let now = Date.parse('2026-12-12T12:00:05Z');
    const runs = recordRuns(config, () => now);
    await runs.scanning();

    const first = await runs.start(move('AAA'));
    expect((await readRunLog(config)).current?.steps.map((s) => s.key)).toEqual([
      'found',
      'news',
      'evidence',
    ]);
    now += 20_000;
    await first.collected('no news in the Angler feed', 42);
    await first.writing();
    const writing = await readRunLog(config);
    expect(writing.current?.steps.find((s) => s.key === 'note')).toMatchObject({
      startedAt: '2026-12-12T12:00:25.000Z',
    });
    expect(writing.current?.steps.find((s) => s.key === 'news')?.result).toBe(
      'no news in the Angler feed',
    );
    await first.stored(55);
    expect(
      (await readRunLog(config)).current?.steps.find((s) => s.key === 'evidence'),
    ).toMatchObject({
      endedAt: '2026-12-12T12:00:25.000Z',
      result: '55 stored figures, each with its source',
    });
    now += 60_000;
    await runs.end(
      { kind: 'note', text: 'note written', noteId: 'n1' },
      '2026-12-12T13:01:25.000Z',
    );

    const second = await runs.start(move('BBB'));
    await second.collected('news in the Angler feed', 30);
    await second.writing();
    await runs.end({ kind: 'failed', text: 'failed: the language model did not answer' });
    await runs.idle('2026-12-12T12:10:00.000Z');

    const log = await readRunLog(config);
    expect(log.current).toBeUndefined();
    expect(log.nextCheckAt).toBe('2026-12-12T12:10:00.000Z');
    expect(log.scanningSince).toBeUndefined();
    const [failed, written] = log.finished;
    expect(failed?.outcome?.kind).toBe('failed');
    expect(failed?.steps.find((s) => s.key === 'note')).toMatchObject({
      failed: true,
      result: 'failed: the language model did not answer',
    });
    expect(written?.steps.find((s) => s.key === 'note')).toMatchObject({ href: '/notes/n1#main' });
    expect(written?.steps.find((s) => s.key === 'grade')).toMatchObject({
      startedAt: '2026-12-12T13:01:25.000Z',
    });
    expect(written?.steps.find((s) => s.key === 'found')?.result).toBe('+21.50% over 1h');
  });

  it('keeps the newest finished runs only, and reads an empty log when none was written', async () => {
    const config = loadConfig({ MOVERS_DATA_DIR: dir });
    expect(await readRunLog(config)).toEqual({ finished: [] });
    const runs = recordRuns(config);
    for (const symbol of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) {
      await runs.start(move(symbol));
      await runs.end({ kind: 'skipped', text: 'skipped' });
    }
    const { finished } = await readRunLog(config);
    expect(finished.map((run) => run.move.token.symbol)).toEqual(['G', 'F', 'E', 'D', 'C']);
  });
});
