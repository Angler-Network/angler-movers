import { relative } from 'node:path';
import type { Config } from '../config.ts';
import { collectEvidence } from '../evidence/collect.ts';
import { WINDOWS } from '../evidence/window.ts';
import type { Move } from '../model.ts';
import type { NoteModel } from '../note/provider.ts';
import { recordNoteFixture, saveNoteFixture } from '../note/record.ts';
import { createNewsSource, type NewsLiveOptions, recordNews } from '../sources/angler/index.ts';
import {
  type CoingeckoSource,
  coingeckoSource,
  recordToken,
  recordTopHolders,
} from '../sources/coingecko/index.ts';
import {
  chainFixturePath,
  createChainSource,
  type Rpc,
  recordMint,
} from '../sources/solana/index.ts';
import { removeFiles, writeJson } from './staging.ts';

export type LiveSources = {
  coingecko: CoingeckoSource;
  news: NewsLiveOptions;
  rpc: Rpc;
};

const MS_PER_HOUR = 3_600_000;
const LONGEST_WINDOW_HOURS = Math.max(...Object.values(WINDOWS).map((w) => w.hours));

/** Error name and message: they name the route and the field, never a key or a URL with one. */
function describe(error: unknown): string {
  if (!(error instanceof Error)) return 'Error';
  return `${error.name}: ${error.message.slice(0, MAX_REASON_CHARS)}`;
}

const MAX_REASON_CHARS = 300;

export type TokenOutcome = { recorded: true } | { recorded: false; reason: string };

/**
 * Records every source for one move into the staging directory, builds its evidence from what was
 * just written, and asks the model for a draft. A move without news, without a draft that passes
 * the grounding check, or with a failing source leaves no file behind.
 * `config.fixturesDir` is the staging directory and `config.demoMode` is true, so the evidence is
 * collected from the recorded files: the set is proven to reproduce the evidence before it ships.
 */
export async function recordMove(
  config: Config,
  live: LiveSources,
  move: Move,
  now: Date,
  model: NoteModel | undefined,
  warn: (message: string) => void,
): Promise<TokenOutcome> {
  const staging = config.fixturesDir;
  if (!staging) throw new Error('The recorder writes to a staging directory: fixturesDir is unset');
  const written: string[] = [];
  const write = async (path: string, json: unknown) => {
    await writeJson(staging, path, json);
    written.push(path);
  };
  try {
    const { mint, symbol } = move.token;
    const to = new Date(move.detectedAt);
    const from = new Date(to.getTime() - config.recorder.newsLookbackHours * MS_PER_HOUR);
    const news = await recordNews(live.news, symbol, from, to);
    if (!news || news.citable === 0) return { recorded: false, reason: 'no news in the lookback' };

    const coingecko = await recordToken(live.coingecko, mint, {
      ohlcv: {
        timeframe: config.evidence.ohlcvTimeframe,
        aggregate: config.evidence.ohlcvAggregate,
        limit: LONGEST_WINDOW_HOURS,
      },
      maxPools: config.recorder.maxPools,
      maxTrades: config.recorder.maxTrades,
    });
    // The top-holders route needs a paid plan: a keyless recording has none, and the note has no holder figure.
    const holders = config.coingecko.apiKey ? await recordTopHolders(live.coingecko, mint) : [];
    const chain = await recordMint(live.rpc, mint, now);
    for (const file of [...coingecko, ...holders]) await write(`coingecko/${file.path}`, file.json);
    await write(`angler/${news.path}`, news.json);
    await write(chainFixturePath(mint), chain);

    const evidence = await collectEvidence(
      move,
      {
        coingecko: coingeckoSource(config),
        chain: createChainSource(config),
        news: createNewsSource(config),
      },
      config.evidence,
      { now: () => now, warn },
    );
    if (model) {
      const fixture = await recordNoteFixture(config, move, evidence, model);
      if (!fixture) {
        await removeFiles(staging, written);
        return { recorded: false, reason: 'no grounded draft' };
      }
      written.push(relative(staging, await saveNoteFixture(config, fixture)));
    }
    return { recorded: true };
  } catch (error) {
    await removeFiles(staging, written);
    return { recorded: false, reason: describe(error) };
  }
}
