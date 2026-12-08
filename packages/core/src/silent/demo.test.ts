import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { createPipeline } from '../explain/index.ts';
import { fixturesRoot } from '../fixtures.ts';
import { readManifest } from '../manifest.ts';
import { renderNote } from '../note/render.ts';

const dataDir = await mkdtemp(join(tmpdir(), 'silent-demo-'));
afterAll(() => rm(dataDir, { recursive: true, force: true }));

const config = loadConfig({ MOVERS_DATA_DIR: dataDir });
const { tokens } = await readManifest(fixturesRoot(config));
const options = { coingeckoUrl: config.attribution.coingeckoUrl };

describe('the recorded demo set', () => {
  it('marks exactly one silent token in the manifest', () => {
    expect(tokens.filter((token) => token.silent)).toHaveLength(1);
  });

  it('shows the silent section with its sources for the silent token', async () => {
    const silent = tokens.find((token) => token.silent);
    if (!silent) throw new Error('no silent token');
    const note = await createPipeline(config).explain(silent.symbol);
    const out = renderNote(note, 'markdown', options);

    expect(out).toContain('**Silent move**');
    expect(out).toMatch(/No news in the Angler feed in \[/);
    expect(out).toContain(`${config.angler.baseUrl}/v1/news?coin=${silent.symbol}`);
    expect(out).toMatch(/no liquidity history, so no change in liquidity is stated/);
    expect(out).not.toMatch(/no news (exists?|at all|anywhere)/i);
  });

  it('adds no section to a token the recording did not find silent', async () => {
    const other = tokens.find((token) => !token.silent);
    if (!other) throw new Error('no other token');
    const note = await createPipeline(config).explain(other.symbol);
    expect(note.sections).toBeUndefined();
  });
});
