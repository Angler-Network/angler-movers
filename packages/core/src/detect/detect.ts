import type { Config } from '../config/config.ts';
import type { Move } from '../data-model.ts';
import { type CoingeckoSource, lookupMint } from '../sources/coingecko/index.ts';
import { mapLimit } from '../util/concurrency.ts';
import { errorName } from '../util/error-name.ts';
import { followedMints, readFollowStore } from '../wallet/store.ts';
import { type Candidate, marketChanges, poolCandidates } from './candidates.ts';
import { noteMoves } from './pool-change.ts';
import { readSeen, writeSeen } from './seen.ts';
import { exceedsThreshold, reportedEntries, selectMoves } from './select.ts';

type Detector = Config['detector'];

export interface DetectOptions {
  now?: Date;
  /** Receives one line for each input that failed and was skipped. */
  warn?: (message: string) => void;
}

/** One failing input must not stop the others: it is reported by source and error name, then skipped. */
async function isolated(
  source: string,
  warn: (message: string) => void,
  load: () => Promise<Candidate[]>,
): Promise<Candidate[]> {
  try {
    return await load();
  } catch (error) {
    warn(`detector: skipped ${source}: ${errorName(error)}`);
    return [];
  }
}

async function marketCandidates(
  source: CoingeckoSource,
  detector: Detector,
  network: string,
  warn: (message: string) => void,
): Promise<Candidate[]> {
  const { data: markets } = await source.markets();
  const changes = marketChanges(markets).filter((c) =>
    exceedsThreshold(c.changePct, detector.thresholdPct),
  );
  const ids = [...new Set(changes.map((c) => c.coingeckoId))];
  const found = await mapLimit(ids, detector.lookupConcurrency, async (id) => {
    try {
      return await lookupMint(source, id, network);
    } catch (error) {
      warn(`detector: skipped coin lookup: ${errorName(error)}`);
      return undefined;
    }
  });
  const mints = new Map(ids.map((id, i) => [id, found[i]]));
  return changes.flatMap((c) => {
    const mint = mints.get(c.coingeckoId);
    if (!mint) return [];
    const token = {
      symbol: c.symbol,
      name: c.name,
      mint,
      coingeckoId: c.coingeckoId,
      ...(c.image && { image: c.image }),
    };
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

/** `FOLLOWED_TOKENS` plus the mints of the followed wallets, read on every run so a new follow counts at once. */
export async function followedList(
  config: Config,
  warn: (message: string) => void,
): Promise<string[]> {
  const storePath = `${config.dataDir}/${config.wallet.followedFile}`;
  try {
    const stored = followedMints(await readFollowStore(storePath));
    return [...new Set([...config.detector.followedTokens, ...stored])];
  } catch (error) {
    warn(`detector: skipped followed wallets: ${errorName(error)}`);
    return [...config.detector.followedTokens];
  }
}

async function followedCandidates(
  source: CoingeckoSource,
  detector: Detector,
  mints: readonly string[],
  network: string,
  warn: (message: string) => void,
): Promise<Candidate[]> {
  const perToken = await mapLimit(mints, detector.lookupConcurrency, (mint) =>
    isolated(`followed token ${mint}`, warn, async () => {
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

/** Every window of every token that the three inputs report, before the threshold and the seen-state apply. */
export async function collectCandidates(
  config: Config,
  source: CoingeckoSource,
  warn: (message: string) => void,
): Promise<Candidate[]> {
  const { detector } = config;
  const { network } = config.coingecko;
  const [markets, trending, followed] = await Promise.all([
    isolated('markets', warn, () => marketCandidates(source, detector, network, warn)),
    isolated('trending pools', warn, () => trendingCandidates(source, detector)),
    followedList(config, warn).then((mints) =>
      followedCandidates(source, detector, mints, network, warn),
    ),
  ]);
  return [...followed, ...trending, ...markets];
}

/** The moves of one scan. A move stays unreported until `commit` records it. */
export interface Detection {
  moves: Move[];
  /** How many distinct tokens the scan looked at, before the threshold. */
  scannedTokens: number;
  /** Records the move as reported, so the next scan skips it. Call it once the move has a stored note. */
  commit(move: Move): Promise<void>;
}

/**
 * Finds the tokens that moved at least the threshold in a window and were not reported in it yet,
 * one move per token. Nothing is recorded until `commit`: a move whose note failed comes back on
 * the next scan. A commit records every window of the token over the threshold, so the token does
 * not return with its next window. Followed tokens are checked on every run, whether or not they
 * appear in the markets or the trending list. A move is listed only if its note
 * can be written: the top pool shows a change that reaches the threshold and goes the way the
 * trigger went (`noteMove`). The change listed is the top pool's, so a list and a note show one number.
 */
export async function scanMoves(
  config: Config,
  source: CoingeckoSource,
  { now = new Date(), warn = console.warn }: DetectOptions = {},
): Promise<Detection> {
  const { detector } = config;
  const seenPath = `${config.dataDir}/${detector.seenFile}`;

  const candidates = await collectCandidates(config, source, warn);
  const seen = await readSeen(seenPath);
  const select = {
    thresholdPct: detector.thresholdPct,
    windowsSec: detector.windowsSec,
    seen,
    now,
  };
  const selected = selectMoves(candidates, select);
  const { moves, skipped } = await noteMoves(source, selected, {
    thresholdPct: detector.thresholdPct,
    usual: {
      multiple: detector.usualMultiple,
      days: detector.usualDays,
      windowsSec: detector.windowsSec,
    },
    floors: config.evidence,
    concurrency: detector.lookupConcurrency,
    warn,
  });

  const committed: Move[] = [];
  let writing: Promise<void> = Promise.resolve();
  const detection: Detection = {
    moves,
    scannedTokens: new Set(candidates.map(({ token }) => token.mint)).size,
    commit(move) {
      committed.push(move);
      writing = writing.then(() =>
        writeSeen(
          seenPath,
          [...seen, ...reportedEntries(committed, candidates, select)],
          detector.windowsSec,
          now,
        ),
      );
      return writing;
    },
  };
  // A skipped move is decided: it is logged once and recorded, so the next scan does not raise it again.
  for (const { move, reason } of skipped) {
    warn(`detector: skipped ${move.token.symbol}: ${reason}`);
    await detection.commit(move);
  }
  return detection;
}

/** The moves of a scan, all recorded as reported at once. */
export async function detectMoves(
  config: Config,
  source: CoingeckoSource,
  options: DetectOptions = {},
): Promise<Move[]> {
  const { moves, commit } = await scanMoves(config, source, options);
  for (const move of moves) await commit(move);
  return moves;
}
