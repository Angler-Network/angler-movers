import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { openActivity, readActivity } from './activity.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'activity-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const T0 = Date.parse('2026-12-12T00:30:00Z');
const HOUR = 3_600_000;

describe('what the Who knew watcher did', () => {
  it('counts the tags it decided by group, the notes it wrote, and only the hours of the window', async () => {
    const config = loadConfig({ MOVERS_DATA_DIR: dir });
    let now = T0;
    const activity = openActivity(config, () => now);
    await activity.decided([
      { kind: 'skip', reason: 'no Solana mint' },
      { kind: 'skip', reason: 'stablecoin' },
      { kind: 'skip', reason: 'mentioned in passing' },
    ]);
    now = T0 + 2 * HOUR;
    await activity.decided([
      { kind: 'event' },
      { kind: 'known' },
      { kind: 'skip', reason: 'price alert or market recap' },
    ]);
    await activity.noteWritten();

    const all = await readActivity(config, now);
    expect(all).toMatchObject({ hours: 24, tags: 5, events: 1, notes: 1 });
    expect(all.lastNoteAt).toBe('2026-12-12T02:30:00.000Z');
    expect(all.skipped).toEqual([
      { reason: 'not a Solana token', count: 2 },
      { reason: 'not about the token', count: 1 },
      { reason: 'price alert or market recap', count: 1 },
    ]);

    const lastHour = await readActivity({ ...config, hours: 1 }, now);
    expect(lastHour).toMatchObject({ tags: 2, events: 1, notes: 1 });
  });

  it('reads an empty report when the watcher wrote nothing yet', async () => {
    const config = loadConfig({ MOVERS_DATA_DIR: join(dir, 'none') });
    expect(await readActivity(config, T0)).toEqual({
      hours: 24,
      tags: 0,
      events: 0,
      notes: 0,
      skipped: [],
    });
  });
});
