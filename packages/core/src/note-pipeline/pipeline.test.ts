import { cp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.ts';
import type { Evidence, Move, NoteDraft } from '../data-model.ts';
import { MARKET_CHANGE_LABEL } from '../evidence/collect/fetch-coingecko.ts';
import { checkGrounding } from '../note/index.ts';
import { createNewsSource } from '../sources/angler/index.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { createChainSource } from '../sources/solana/index.ts';
import { withYoungPool } from '../testing/coingecko.ts';
import { groundedDraft } from '../testing/note.ts';
import { tempDir } from '../testing/temp-dir.ts';
import { FixtureMissingError, fixturesRoot } from '../util/files/fixtures.ts';
import { readManifest } from '../util/files/manifest.ts';
import { DemoNotRecordedError } from './demo-only.ts';
import { createPipeline, MoveSkippedError } from './pipeline.ts';

const { tokens } = await readManifest(fixturesRoot(loadConfig({})));
const [recorded] = tokens;
if (!recorded) throw new Error('the fixture manifest lists no token');

async function demoPipeline() {
  const dataDir = await tempDir('movers-explain-');
  return createPipeline(loadConfig({ MOVERS_DATA_DIR: dataDir }));
}

describe('explain in demo mode', () => {
  it('resolves a recorded mint and stores a grounded note', async () => {
    const pipeline = await demoPipeline();
    const note = await pipeline.explain(recorded.mint);
    expect(note.move.token.symbol).toBe(recorded.symbol);
    expect(note.demo).toBe(true);
    expect(checkGrounding(note.draft, note.evidence).ok).toBe(true);
    expect(await pipeline.store.get(note.id)).toEqual(note);
  });

  it('returns the stored note for the same token and window while it is younger than the window', async () => {
    const pipeline = await demoPipeline();
    const first = await pipeline.explain(recorded.mint);
    const second = await pipeline.explain(first.move.token.mint);
    expect(second.id).toBe(first.id);
    expect(await pipeline.store.list()).toHaveLength(1);
  });

  it('does not write a second note for a move the stored note already explains', async () => {
    const pipeline = await demoPipeline();
    const first = await pipeline.explain(recorded.mint);
    await expect(pipeline.explainMove(first.move)).rejects.toThrow(MoveSkippedError);
    expect(await pipeline.store.list()).toHaveLength(1);
  });

  it('writes a new note once the stored one is older than the window', async () => {
    const pipeline = await demoPipeline();
    const first = await pipeline.explain(recorded.mint);
    const day = 24 * 3_600_000;
    const createdAt = new Date(Date.parse(first.createdAt) - 2 * day).toISOString();
    await pipeline.store.save({ ...first, createdAt });
    const second = await pipeline.explain(recorded.mint);
    expect(second.id).not.toBe(first.id);
    expect(await pipeline.store.list()).toHaveLength(2);
  });

  it('names the recorded window and stores nothing for a window that was not recorded', async () => {
    const pipeline = await demoPipeline();
    const first = await pipeline.explain(recorded.mint);
    const { window } = first.move;
    const other = (['1h', '6h', '24h'] as const).find((name) => name !== window);
    const error = await pipeline.explain(recorded.mint, other).catch((e) => e);
    expect(error).toBeInstanceOf(DemoNotRecordedError);
    expect(error.message).toContain(`the ${window} window of ${recorded.symbol} only`);
    expect((await pipeline.explain(recorded.mint, window)).id).toBe(first.id);
    expect(await pipeline.store.list()).toHaveLength(1);
  });

  it('says so when demo mode has no data for the symbol', async () => {
    const pipeline = await demoPipeline();
    const error = await pipeline.explain('NOPE').catch((e) => e);
    expect(error).toBeInstanceOf(DemoNotRecordedError);
    const symbols = (await readManifest(fixturesRoot(loadConfig({})))).tokens.map((t) => t.symbol);
    expect(error.message).toContain(`recorded data for ${symbols.join(', ')} only`);
    expect(error.message).not.toContain('fixture');
    expect(await pipeline.store.list()).toEqual([]);
  });

  it('points the token of the Who knew event to its command, not to a missing draft', async () => {
    const { whoknew } = await readManifest(fixturesRoot(loadConfig({})));
    if (!whoknew) throw new Error('the fixture manifest has no Who knew event');
    const error = await (await demoPipeline()).explain(whoknew.symbol).catch((e) => e);
    expect(error).toBeInstanceOf(DemoNotRecordedError);
    expect(error.message).toContain(`movers whoknew ${whoknew.newsId}`);
    expect(error.message).not.toContain('No recorded draft');
  });

  it('says the same for the evidence of a token that was not recorded', async () => {
    const error = await (await demoPipeline()).evidence('NOPE').catch((e) => e);
    expect(error).toBeInstanceOf(DemoNotRecordedError);
    expect(error.message).not.toContain('fixture');
  });

  it('keeps the missing-file error for a recorded token whose fixture is gone', async () => {
    const root = await tempDir('movers-fixtures-');
    await cp(fixturesRoot(loadConfig({})), root, { recursive: true });
    await rm(join(root, 'coingecko', 'search', `${recorded.symbol.toLowerCase()}.json`));
    const pipeline = createPipeline(
      loadConfig({ MOVERS_DATA_DIR: await tempDir('movers-explain-'), MOVERS_FIXTURES_DIR: root }),
    );
    for (const call of [pipeline.explain, pipeline.evidence]) {
      const error = await call(recorded.symbol).catch((e) => e);
      expect(error).toBeInstanceOf(FixtureMissingError);
    }
  });
});

/** Live mode with the fixture sources standing in for the live APIs and a model that writes a grounded draft. */
async function livePipeline(
  wrap: (source: CoingeckoSource) => CoingeckoSource = (source) => source,
) {
  const dataDir = await tempDir('movers-live-');
  const config = loadConfig({
    DEMO_MODE: 'false',
    COINGECKO_API_KEY: 'test-key',
    LLM_API_KEY: 'test-key',
    LLM_MODEL: 'test-model',
    MOVERS_DATA_DIR: dataDir,
  });
  const demo = loadConfig({});
  const coingecko = wrap(coingeckoSource(demo));
  const sources = { coingecko, chain: createChainSource(demo), news: createNewsSource(demo) };
  const seen: { move: Move; evidence: readonly Evidence[] }[] = [];
  const model = {
    async draft(move: Move, evidence: readonly Evidence[]): Promise<NoteDraft> {
      seen.push({ move, evidence });
      return groundedDraft(move, evidence);
    },
  };
  return { pipeline: createPipeline(config, { coingecko, sources, model }), seen };
}

describe('explain in live mode', () => {
  it('collects evidence, has the model write from it, and stores that note', async () => {
    const { pipeline, seen } = await livePipeline();

    const note = await pipeline.explain(recorded.mint);

    expect(note.demo).toBe(false);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.evidence.length).toBeGreaterThan(0);
    // The evidence the model wrote from comes first and keeps its numbers; the signs the calls name follow it.
    const collected = seen[0]?.evidence ?? [];
    expect(note.evidence.slice(0, collected.length)).toEqual(collected);
    for (const item of note.evidence.slice(collected.length)) {
      expect(Number(item.id.slice(1))).toBeGreaterThan(collected.length);
    }
    expect(note.expectation).toMatchObject({ rule: 'three_calls' });
    expect(note.move).toEqual(seen[0]?.move);
    expect(Number.isFinite(note.move.changePct)).toBe(true);
    // One number for one move: the list shows the change the note states.
    const cited = note.evidence.find((item) => item.kind === 'price_change');
    expect(note.move.changePct).toBe(cited?.value);
    expect(checkGrounding(note.draft, note.evidence).ok).toBe(true);
  });

  it('reports the figure count of the stored note, with the figures the calls add after the evidence step', async () => {
    const { pipeline } = await livePipeline();
    const counts: { collected?: number; stored?: number } = {};
    const progress = {
      async collected(_news: string, items: number) {
        counts.collected = items;
      },
      async writing() {},
      async stored(items: number) {
        counts.stored = items;
      },
    };

    const note = await pipeline.explain(recorded.mint, undefined, { progress });

    expect(counts.stored).toBe(note.evidence.length);
    expect(counts.collected).toBeLessThan(note.evidence.length);
  });

  it('explains the window asked for, and gives the stored note back when no window is asked', async () => {
    const { pipeline, seen } = await livePipeline();

    const hour = await pipeline.explain(recorded.mint, '1h');
    const unasked = await pipeline.explain(recorded.mint);
    const sixHours = await pipeline.explain(recorded.mint, '6h');

    expect([hour.move.window, sixHours.move.window]).toEqual(['1h', '6h']);
    expect(unasked.id).toBe(hour.id);
    expect(seen).toHaveLength(2);
    for (const note of [hour, sixHours]) {
      const named = note.evidence.find((item) => item.kind === 'window');
      expect(named?.value).toBe(note.move.window === '1h' ? '1 hour' : '6 hours');
    }
  });

  it('gives a young pool the change of its evidence, since the open of its first candle', async () => {
    const start = Math.floor(Date.now() / 1000) - 20 * 60;
    const { pipeline } = await livePipeline((source) =>
      withYoungPool(source, recorded.mint, new Date(start * 1000).toISOString(), [
        [start, 1, 2, 1, 2, 100],
        [start + 600, 2, 6, 2, 5, 100],
      ]),
    );
    const { move, evidence } = await pipeline.evidence(recorded.mint, '1h');
    const changes = evidence.filter(
      (item) => item.kind === 'price_change' && item.label !== MARKET_CHANGE_LABEL,
    );
    expect(changes.map((item) => item.value)).toEqual([400]);
    expect(move).toMatchObject({ changePct: 400, sinceOpen: true });
  });

  it('skips a detected move that its evidence does not show: no model call, no note', async () => {
    const { pipeline, seen } = await livePipeline();
    const { move } = await pipeline.evidence(recorded.mint);

    const error = await pipeline
      .explainMove({ ...move, changePct: -move.changePct })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(MoveSkippedError);
    expect(seen).toEqual([]);
    expect(await pipeline.store.list()).toEqual([]);
  });
});
