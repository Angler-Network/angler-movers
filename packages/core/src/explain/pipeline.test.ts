import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { checkGrounding } from '../note/index.ts';
import { createPipeline } from './pipeline.ts';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function demoPipeline() {
  const dataDir = await mkdtemp(join(tmpdir(), 'movers-explain-'));
  dirs.push(dataDir);
  return createPipeline(loadConfig({ MOVERS_DATA_DIR: dataDir }));
}

describe('explain in demo mode', () => {
  it('resolves a symbol from the markets fixture and stores a grounded note', async () => {
    const pipeline = await demoPipeline();
    const note = await pipeline.explain('bonk');
    expect(note.move.token.symbol).toBe('BONK');
    expect(note.demo).toBe(true);
    expect(checkGrounding(note.draft, note.evidence).ok).toBe(true);
    expect(await pipeline.store.get(note.id)).toEqual(note);
  });

  it('resolves a mint to the same token as its symbol', async () => {
    const pipeline = await demoPipeline();
    const bySymbol = await pipeline.explain('WIF');
    const byMint = await pipeline.explain(bySymbol.move.token.mint);
    expect(byMint.move.token.mint).toBe(bySymbol.move.token.mint);
  });

  it('says so when demo mode has no data for the symbol', async () => {
    const pipeline = await demoPipeline();
    await expect(pipeline.explain('NOPE')).rejects.toThrow('No fixture recorded for search/nope');
    expect(await pipeline.store.list()).toEqual([]);
  });
});
