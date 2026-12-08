import type { Config } from '../config.ts';
import { detectMoves } from '../detect/index.ts';
import { MS_PER_HOUR } from '../evidence/window.ts';
import { HttpError } from '../http.ts';
import { MANIFEST_FILE, type Manifest } from '../manifest.ts';
import type { Move } from '../model.ts';
import type { NoteModel } from '../note/provider.ts';
import { newsFixtureFile } from '../sources/angler/fixture-name.ts';
import { coingeckoSource, recordMarketData } from '../sources/coingecko/index.ts';
import { type Candidate, pickOrder } from './select.ts';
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

const AUTH_STATUSES: ReadonlySet<number> = new Set([401, 403]);

/**
 * Reads the news page of each move over the widest window. A refused key (401 or 403) stops the
 * run: every other move would fail the same way. Any other failure leaves that move without a page.
 */
async function readNews(
  config: Config,
  live: LiveSources,
  moves: readonly Move[],
  to: Date,
  warn: (message: string) => void,
): Promise<Candidate[]> {
  const { newsLookbackHours, newsLookbackSteps } = config.recorder;
  const from = new Date(to.getTime() - newsLookbackHours * newsLookbackSteps * MS_PER_HOUR);
  const candidates: Candidate[] = [];
  for (const move of moves) {
    try {
      candidates.push({ move, page: await live.news(move.token.symbol, from, to) });
    } catch (error) {
      if (error instanceof HttpError && AUTH_STATUSES.has(error.status)) throw error;
      warn(
        `skipped ${move.token.symbol}: news not read (${error instanceof Error ? error.name : 'Error'})`,
      );
    }
  }
  return candidates;
}

/** The detector's moves with a symbol that can name a news fixture, once each, at most `maxMoves`. */
function triable(moves: readonly Move[], maxMoves: number): Move[] {
  const names = new Set<string>();
  return moves
    .filter(({ token }) => {
      const name = newsFixtureFile(token.symbol)?.toLowerCase();
      if (!name || names.has(name)) return false;
      names.add(name);
      return true;
    })
    .slice(0, maxMoves);
}

/**
 * Picks the demo tokens from live data and records one set into `config.fixturesDir`. The detector
 * runs on the live markets and trending pools; of its largest moves (at most `recorder.maxMoves`)
 * the ones with news and a Coingecko coin id come first, then coins with no news, then tokens with
 * news but no coin id. They are recorded until `recorder.tokenCount` tokens are done. Throws when
 * no token is recorded.
 */
export async function recordFixtures(
  config: Config,
  live: LiveSources,
  { now, onchainProvider, model, warn }: RunOptions,
): Promise<Manifest> {
  const staging = config.fixturesDir;
  if (!staging) throw new Error('The recorder writes to a staging directory: fixturesDir is unset');
  const { tokenCount, maxMoves, newsLookbackHours, newsLookbackSteps } = config.recorder;

  const moves = await detectMoves(config, live.coingecko, { now, warn });
  warn(`detector: ${moves.length} moves over ${config.detector.thresholdPct}%`);
  for (const file of await recordMarketData(live.coingecko, config.detector.trendingDuration)) {
    await writeJson(staging, `coingecko/${file.path}`, file.json);
  }

  const candidates = await readNews(config, live, triable(moves, maxMoves), now, warn);
  const order = pickOrder(candidates, {
    hours: newsLookbackHours,
    steps: newsLookbackSteps,
    to: now,
  });
  const tokens: Manifest['tokens'] = [];
  for (const { move, news } of order) {
    if (tokens.length >= tokenCount) break;
    const { symbol, mint, coingeckoId } = move.token;
    const outcome = await recordMove(config, live, move, news, now, model, warn);
    if (!outcome.recorded) {
      warn(`skipped ${symbol}: ${outcome.reason}`);
      continue;
    }
    tokens.push({ symbol, mint, coingeckoId: coingeckoId ?? null });
    warn(`recorded ${symbol} (${tokens.length} of ${tokenCount})${news ? '' : ', no news'}`);
  }
  if (tokens.length === 0) throw new NothingRecordedError('No move could be recorded');

  const wallet = await recordWallet(
    config,
    coingeckoSource(config),
    live.rpc,
    tokens.map((t) => t.mint),
    now,
    warn,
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
