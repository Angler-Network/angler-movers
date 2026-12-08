import type { Config } from '../config.ts';
import { FixtureError } from '../fixtures.ts';
import { HttpError } from '../http.ts';
import type { Move } from '../model.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { type Candidate, marketChanges, poolCandidates } from './candidates.ts';
import { readSeen, writeSeen } from './seen.ts';
import { exceedsThreshold, selectMoves } from './select.ts';

type Detector = Config['detector'];

const NOT_FOUND = 404;

/** A coin with no page (no fixture in demo mode, 404 live) has no mint to explain, so it is skipped. */
async function lookupMint(
  source: CoingeckoSource,
  id: string,
  network: string,
): Promise<string | undefined> {
  try {
    return (await source.coin(id)).data.platforms[network] ?? undefined;
  } catch (error) {
    if (
      error instanceof FixtureError ||
      (error instanceof HttpError && error.status === NOT_FOUND)
    ) {
      return undefined;
    }
    throw error;
  }
}

async function marketCandidates(
  source: CoingeckoSource,
  detector: Detector,
  network: string,
): Promise<Candidate[]> {
  const { data: markets } = await source.markets();
  const changes = marketChanges(markets).filter((c) =>
    exceedsThreshold(c.changePct, detector.thresholdPct),
  );
  const ids = [...new Set(changes.map((c) => c.coingeckoId))];
  const found = await Promise.all(ids.map((id) => lookupMint(source, id, network)));
  const mints = new Map(ids.map((id, i) => [id, found[i]]));
  return changes.flatMap((c) => {
    const mint = mints.get(c.coingeckoId);
    if (!mint) return [];
    const token = { symbol: c.symbol, name: c.name, mint, coingeckoId: c.coingeckoId };
    return [
      { trigger: 'gainers_losers' as const, token, window: c.window, changePct: c.changePct },
    ];
  });
}

async function trendingCandidates(
  source: CoingeckoSource,
  detector: Detector,
): Promise<Candidate[]> {
  const { data } = await source.trendingPools(detector.trendingDuration);
  const tokens = new Map((data.included ?? []).map((t) => [t.id, t.attributes]));
  return data.data.flatMap((pool) => {
    const base = tokens.get(pool.relationships.base_token.data.id);
    return base ? poolCandidates('trending_pool', pool, base) : [];
  });
}

async function followedCandidates(
  source: CoingeckoSource,
  mints: readonly string[],
  network: string,
): Promise<Candidate[]> {
  const perToken = await Promise.all(
    mints.map(async (mint) => {
      const [token, pools] = await Promise.all([source.token(mint), source.tokenPools(mint)]);
      const pool = pools.data.data.find(
        (p) => p.relationships.base_token.data.id === `${network}_${mint}`,
      );
      if (!pool) return [];
      return poolCandidates('followed', pool, { ...token.data.data.attributes, address: mint });
    }),
  );
  return perToken.flat();
}

/**
 * Finds the tokens that moved at least the threshold in a window and were not reported in it yet,
 * and records them as reported. Followed tokens are checked on every run, whether or not they
 * appear in the markets or the trending list.
 */
export async function detectMoves(
  config: Config,
  source: CoingeckoSource,
  now: Date = new Date(),
): Promise<Move[]> {
  const { detector } = config;
  const { network } = config.coingecko;
  const seenPath = `${config.dataDir}/${detector.seenFile}`;

  const [markets, trending, followed, seen] = await Promise.all([
    marketCandidates(source, detector, network),
    trendingCandidates(source, detector),
    followedCandidates(source, detector.followedTokens, network),
    readSeen(seenPath),
  ]);
  const moves = selectMoves([...followed, ...trending, ...markets], {
    thresholdPct: detector.thresholdPct,
    windowsSec: detector.windowsSec,
    seen,
    now,
  });

  const reported = moves.map((m) => ({
    mint: m.token.mint,
    window: m.window,
    reportedAt: m.detectedAt,
  }));
  await writeSeen(seenPath, [...seen, ...reported], detector.windowsSec, now);
  return moves;
}
