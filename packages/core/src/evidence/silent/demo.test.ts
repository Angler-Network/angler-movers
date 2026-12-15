import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import { renderNote } from '../../note/render/render.ts';
import { createPipeline } from '../../note-pipeline/index.ts';
import { fixturesRoot } from '../../util/files/fixtures.ts';
import { readManifest } from '../../util/files/manifest.ts';

const dataDir = await mkdtemp(join(tmpdir(), 'silent-demo-'));
afterAll(() => rm(dataDir, { recursive: true, force: true }));

const config = loadConfig({ MOVERS_DATA_DIR: dataDir });
const { tokens } = await readManifest(fixturesRoot(config));
const options = { coingeckoUrl: config.attribution.coingeckoUrl };

describe('the recorded demo set', () => {
  it('shows the no-matching-news section with its sources for the token recorded with no Angler news', async () => {
    const silent = tokens.find((token) => token.silent);
    if (!silent) throw new Error('no silent token');
    const note = await createPipeline(config).explain(silent.symbol);
    const out = renderNote(note, 'markdown', options);

    expect(out).toContain('**No matching Angler news**');
    expect(out).toMatch(/No news in the Angler feed in \[/);
    expect(out).toContain(`(${config.angler.newsPageUrl})`);
    expect(out).toContain('the Angler API returned');
    expect(out).toMatch(/no liquidity history, so no change in liquidity is stated/);
    expect(out).not.toMatch(/no news (exists?|at all|anywhere)/i);
  });

  it('adds no such section to a token the recording found Angler news for', async () => {
    const other = tokens.find((token) => !token.silent);
    if (!other) throw new Error('no other token');
    const note = await createPipeline(config).explain(other.symbol);
    expect(note.sections?.map(({ title }) => title)).not.toContain('No matching Angler news');
  });
});
