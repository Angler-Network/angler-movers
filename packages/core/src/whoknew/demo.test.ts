import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { fixturesRoot } from '../fixtures.ts';
import { readManifest } from '../manifest.ts';
import { checkGrounding } from '../note/index.ts';
import { createWhoKnew } from './service.ts';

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
});
