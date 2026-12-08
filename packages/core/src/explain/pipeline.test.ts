import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import type { Evidence, Move, NoteDraft } from '../model.ts';
import { checkGrounding } from '../note/index.ts';
import { createNewsSource } from '../sources/angler/index.ts';
import { coingeckoSource } from '../sources/coingecko/index.ts';
import { createChainSource } from '../sources/solana/index.ts';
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

  it('returns the stored note for the same token and window while it is younger than the window', async () => {
    const pipeline = await demoPipeline();
    const first = await pipeline.explain('bonk');
    const second = await pipeline.explain(first.move.token.mint);
    expect(second.id).toBe(first.id);
    expect(await pipeline.store.list()).toHaveLength(1);
  });

  it('writes a new note once the stored one is older than the window', async () => {
    const pipeline = await demoPipeline();
    const first = await pipeline.explain('bonk');
    const day = 24 * 3_600_000;
    const createdAt = new Date(Date.parse(first.createdAt) - 2 * day).toISOString();
    await pipeline.store.save({ ...first, createdAt });
    const second = await pipeline.explain('bonk');
    expect(second.id).not.toBe(first.id);
    expect(await pipeline.store.list()).toHaveLength(2);
  });

  it('says so when demo mode has no data for the symbol', async () => {
    const pipeline = await demoPipeline();
    await expect(pipeline.explain('NOPE')).rejects.toThrow('No fixture recorded for search/nope');
    expect(await pipeline.store.list()).toEqual([]);
  });
});

describe('explain in live mode', () => {
  it('collects evidence, has the model write from it, and stores that note', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'movers-live-'));
    dirs.push(dataDir);
    const config = loadConfig({
      DEMO_MODE: 'false',
      COINGECKO_API_KEY: 'test-key',
      LLM_API_KEY: 'test-key',
      LLM_MODEL: 'test-model',
      MOVERS_DATA_DIR: dataDir,
    });
    // The fixture sources stand in for the live APIs; only the mode and the model differ from demo.
    const demo = loadConfig({});
    const coingecko = coingeckoSource(demo);
    const sources = { coingecko, chain: createChainSource(demo), news: createNewsSource(demo) };
    const seen: { move: Move; evidence: readonly Evidence[] }[] = [];
    const model = {
      async draft(move: Move, evidence: readonly Evidence[]): Promise<NoteDraft> {
        seen.push({ move, evidence });
        const id = evidence[0]?.id ?? 'e1';
        return {
          headline: `${move.token.symbol} moved {${id}}`,
          sentences: [{ text: `The change was {${id}}.`, evidence: [id] }],
        };
      },
    };

    const note = await createPipeline(config, { coingecko, sources, model }).explain('JUP');

    expect(note.demo).toBe(false);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.evidence.length).toBeGreaterThan(0);
    expect(note.evidence).toEqual(seen[0]?.evidence);
    expect(note.move).toEqual(seen[0]?.move);
    expect(note.move.changePct).toBeCloseTo(-5.71733);
    expect(checkGrounding(note.draft, note.evidence).ok).toBe(true);
  });
});
