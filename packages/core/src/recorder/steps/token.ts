import { relative } from 'node:path';
import type { Config } from '../../config/config.ts';
import type { Move } from '../../data-model.ts';
import { collectEvidence } from '../../evidence/collect/collect.ts';
import { withNoteChange } from '../../evidence/items/move-change.ts';
import { candleLimit, WINDOWS } from '../../evidence/items/window.ts';
import { silentSettings } from '../../evidence/silent/index.ts';
import type { NoteModel } from '../../note/llm/provider.ts';
import { recordNoteFixture, saveNoteFixture } from '../../note/record.ts';
import { newsFixtureFile } from '../../sources/angler/fixture-name.ts';
import { createNewsSource } from '../../sources/angler/index.ts';
import type { ApiNewsPage } from '../../sources/angler/schema.ts';
import {
  type CoingeckoSource,
  coingeckoSource,
  recordToken,
  recordTopHolders,
} from '../../sources/coingecko/index.ts';
import {
  chainFixturePath,
  createChainSource,
  holderAccountsFixturePath,
  type Rpc,
  recordAccounts,
  recordMint,
} from '../../sources/solana/index.ts';
import { removeFiles, writeJson } from '../io/staging.ts';

export type LiveSources = {
  coingecko: CoingeckoSource;
  /** The news page of one coin in a window, undefined when the symbol cannot name a fixture file. */
  news: (symbol: string, from: Date, to: Date) => Promise<ApiNewsPage | undefined>;
  rpc: Rpc;
};

const MAX_REASON_CHARS = 300;

/** Error name and message: they name the route and the field, never a key or a URL with one. */
function describe(error: unknown): string {
  if (!(error instanceof Error)) return 'Error';
  return `${error.name}: ${error.message.slice(0, MAX_REASON_CHARS)}`;
}

export type TokenOutcome = { recorded: true } | { recorded: false; reason: string };

/**
 * Records every source for one move into the staging directory, builds its evidence from what was
 * just written, and asks the model for a draft. A move without a grounded draft, or with a failing
 * source, leaves no file behind. `news` is the page to record, or undefined for a move with none.
 * `config.fixturesDir` is the staging directory and `config.demoMode` is true, so the evidence is
 * collected from the recorded files: the set is proven to reproduce the evidence before it ships.
 */
export async function recordMove(
  config: Config,
  live: LiveSources,
  move: Move,
  news: ApiNewsPage | undefined,
  now: Date,
  model: NoteModel | undefined,
  warn: (message: string) => void,
  /** Collect the silent-move items. Only the silent run sets it: a full run records news of any age, which the silent window would contradict. */
  silent = false,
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
    const coingecko = await recordToken(live.coingecko, mint, {
      ohlcv: {
        ...WINDOWS[move.window].candles,
        limit: candleLimit(move.window),
      },
      maxPools: config.recorder.maxPools,
      maxTrades: config.recorder.maxTrades,
      largeTradeUsd: config.prenews.largeTradeUsd,
    });
    // The top-holders route needs a paid plan: a keyless recording has none, and the note has no holder figure.
    const holders = config.coingecko.apiKey
      ? await recordTopHolders(live.coingecko, mint)
      : { files: [], addresses: [] };
    const chain = await recordMint(live.rpc, mint, now);
    const accounts =
      holders.addresses.length > 0
        ? await recordAccounts(live.rpc, mint, holders.addresses, now)
        : undefined;
    for (const file of [...coingecko, ...holders.files]) {
      await write(`coingecko/${file.path}`, file.json);
    }
    const newsFile = newsFixtureFile(symbol);
    if (news && newsFile) await write(`angler/${newsFile}`, news);
    await write(chainFixturePath(mint), chain);
    if (accounts) await write(holderAccountsFixturePath(mint), accounts);

    const evidence = await collectEvidence(
      move,
      {
        coingecko: coingeckoSource(config),
        chain: createChainSource(config),
        news: createNewsSource(config),
      },
      config.evidence,
      {
        now: () => now,
        warn,
        subjectFields: config.arrival.subjectFields,
        ...(silent && { silent: silentSettings(config) }),
      },
    );
    if (model) {
      const fixture = await recordNoteFixture(
        config,
        withNoteChange(move, evidence),
        evidence,
        model,
      );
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
