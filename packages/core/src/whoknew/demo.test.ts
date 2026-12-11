import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { fixturesRoot } from '../fixtures.ts';
import { readManifest } from '../manifest.ts';
import { checkGrounding } from '../note/index.ts';
import { createWhoKnew } from './service.ts';
import { leadPool } from './verdict.ts';

const dataDir = await mkdtemp(join(tmpdir(), 'movers-whoknew-'));
afterAll(() => rm(dataDir, { recursive: true, force: true }));
const config = loadConfig({ DEMO_MODE: 'true', MOVERS_DATA_DIR: dataDir });
const recorded = (await readManifest(fixturesRoot(config))).whoknew;

describe('the committed Who knew demo event', () => {
  it('is recorded, and demo mode writes a grounded note from it alone, with buyers and the price after, over the whole window', async () => {
    expect(recorded).toBeDefined();
    const notes = await createWhoKnew(config).find(String(recorded?.newsId));
    expect(notes).toHaveLength(1);
    const [note] = notes;
    expect(note?.token.mint).toBe(recorded?.mint);
    expect(note && checkGrounding(note.draft, note.evidence)).toEqual({ ok: true });
    const labels = note?.evidence.map((item) => item.label) ?? [];
    expect(labels.some((label) => label.includes('Largest buyer before publication'))).toBe(true);
    expect(labels).toContain('Pool price change after publication');
    // The recorded range holds the window and the baseline.
    const flags = note?.evidence.filter((i) => i.label.startsWith('Data covers the whole window'));
    expect(flags?.length).toBeGreaterThan(0);
    for (const flag of flags ?? []) expect(flag.value).toBe('yes');
  });

  it('draws the flow chart of the pool the note leads with, the one its figures and buyers are about', async () => {
    const [note] = await createWhoKnew(config).find(String(recorded?.newsId));
    const byId = new Map(note?.evidence.map((item) => [item.id, item]));
    expect(note?.chart?.pool).toBe(leadPool(note?.summary ?? [], byId)?.pool);
    // The same trades, counted the same way: the chart holds the buys of the window the note states.
    const window = note?.chart && (note.chart.windowStart - note.chart.from) / 60_000;
    const lead = leadPool(note?.summary ?? [], byId);
    const stated = Number(byId.get(lead?.buyUsd ?? '')?.value);
    const drawn = note?.chart?.buy
      .slice(Math.floor(window ?? 0), Math.floor(window ?? 0) + 16)
      .reduce((sum, usd) => sum + usd, 0);
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeCloseTo(stated, 0);
  });
});
