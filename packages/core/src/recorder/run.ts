import type { Config } from '../config.ts';
import { detectMoves } from '../detect/index.ts';
import { MANIFEST_FILE, type Manifest } from '../manifest.ts';
import type { NoteModel } from '../note/provider.ts';
import { newsFixtureFile } from '../sources/angler/fixture-name.ts';
import { coingeckoSource, recordMarketData } from '../sources/coingecko/index.ts';
import { writeJson } from './staging.ts';
import { type LiveSources, recordMove } from './token.ts';
import type { OnchainProvider } from './transport.ts';
import { recordWallet } from './wallet.ts';

export class NothingRecordedError extends Error {
  override name = 'NothingRecordedError';
}

export type RunOptions = {
  now: Date;
  onchainProvider: OnchainProvider;
  model: NoteModel | undefined;
  warn: (message: string) => void;
};

/**
 * Picks the demo tokens from live data and records one set into `config.fixturesDir`: the
 * detector runs on the live markets and trending pools, and the largest moves that have news
 * are recorded until `recorder.tokenCount` tokens are done. Throws when no token is recorded.
 */
export async function recordFixtures(
  config: Config,
  live: LiveSources,
  { now, onchainProvider, model, warn }: RunOptions,
): Promise<Manifest> {
  const staging = config.fixturesDir;
  if (!staging) throw new Error('The recorder writes to a staging directory: fixturesDir is unset');

  const moves = await detectMoves(config, live.coingecko, { now, warn });
  warn(`detector: ${moves.length} moves over ${config.detector.thresholdPct}%`);
  for (const file of await recordMarketData(live.coingecko, config.detector.trendingDuration)) {
    await writeJson(staging, `coingecko/${file.path}`, file.json);
  }

  const tokens: Manifest['tokens'] = [];
  const names = new Set<string>();
  for (const move of moves) {
    if (tokens.length >= config.recorder.tokenCount) break;
    const { symbol, mint, coingeckoId } = move.token;
    const name = newsFixtureFile(symbol)?.toLowerCase();
    if (!name || names.has(name)) {
      warn(`skipped a move: its symbol cannot name a news fixture or repeats one`);
      continue;
    }
    const outcome = await recordMove(config, live, move, now, model, warn);
    if (!outcome.recorded) {
      warn(`skipped ${symbol}: ${outcome.reason}`);
      continue;
    }
    names.add(name);
    tokens.push({ symbol, mint, coingeckoId: coingeckoId ?? null });
    warn(`recorded ${symbol} (${tokens.length} of ${config.recorder.tokenCount})`);
  }
  if (tokens.length === 0) throw new NothingRecordedError('No move could be recorded');

  const wallet = await recordWallet(
    config,
    coingeckoSource(config),
    live.rpc,
    tokens.map((t) => t.mint),
    now,
  ).catch((error) => {
    warn(`wallet: not recorded (${error instanceof Error ? error.name : 'Error'})`);
    return undefined;
  });
  if (wallet) await writeJson(staging, wallet.path, wallet.json);
  else warn('wallet: no swap led to a wallet that holds a recorded token');

  const manifest: Manifest = {
    recordedAt: now.toISOString(),
    onchainProvider,
    tokens,
    ...(wallet ? { wallet: wallet.owner } : {}),
  };
  await writeJson(staging, MANIFEST_FILE, manifest);
  return manifest;
}
