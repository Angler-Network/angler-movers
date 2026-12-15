import type { Config } from '../../config/config.ts';
import { detectMoves } from '../../detect/index.ts';
import { feedBySubject } from '../../evidence/news/news-subject.ts';
import { hasSilentSection, isSilent, itemsInWindow } from '../../evidence/silent/index.ts';
import { loadDemoFixture } from '../../note/index.ts';
import type { NoteModel } from '../../note/llm/provider.ts';
import { resolveMove } from '../../note-pipeline/resolve.ts';
import { toNewsFeed } from '../../sources/angler/schema.ts';
import { MANIFEST_FILE, type Manifest, readManifest } from '../../util/files/manifest.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import { writeJson } from '../io/staging.ts';
import { NothingRecordedError, readNews, triable } from './run.ts';
import { type LiveSources, recordMove } from './token.ts';

export type SilentRunOptions = {
  now: Date;
  model: NoteModel;
  warn: (message: string) => void;
};

/** The page the demo news source replays for the silent move: the feed held nothing in the window. */
const EMPTY_PAGE = { items: [] };

/**
 * Adds one silent move to the fixture set already in `config.fixturesDir` (a copy of the committed
 * set) and keeps every token in it. The detector runs on live data; of its moves with a CoinGecko
 * coin id, the first (largest first) whose Angler feed holds no item about it (one that passes the
 * subject rule) in the silent window is
 * recorded. A symbol that demo mode could not resolve to the same mint is skipped. Throws when no
 * move qualifies.
 */
export async function recordSilentMove(
  config: Config,
  live: LiveSources,
  { now, model, warn }: SilentRunOptions,
): Promise<Manifest> {
  const staging = config.fixturesDir;
  if (!staging) throw new Error('The recorder writes to a staging directory: fixturesDir is unset');
  const manifest = await readManifest(staging);
  const known = new Set(manifest.tokens.map((token) => token.mint));

  const moves = await detectMoves(config, live.coingecko, { now, warn });
  warn(`detector: ${moves.length} moves over ${config.detector.thresholdPct}%`);
  const withCoin = moves.filter((move) => move.token.coingeckoId && !known.has(move.token.mint));
  const from = new Date(now.getTime() - config.silent.newsWindowSec * MS_PER_SEC);
  const candidates = await readNews(
    live,
    triable(withCoin, config.recorder.maxMoves),
    from,
    now,
    warn,
  );

  for (const { move, page } of candidates) {
    const { symbol, mint, coingeckoId } = move.token;
    const about =
      page && feedBySubject(toNewsFeed(page), symbol, config.arrival.subjectFields).about;
    const published = about?.map((item) => item.publishedAt);
    if (!published || !isSilent({ read: true, items: itemsInWindow(published, from, now) })) {
      continue;
    }
    const resolved = await resolveMove(config, live.coingecko, symbol, now).catch(() => undefined);
    if (resolved?.token.mint !== mint) {
      warn(`skipped ${symbol}: the symbol does not name this token`);
      continue;
    }
    const outcome = await recordMove(config, live, move, EMPTY_PAGE, now, model, warn, true);
    if (!outcome.recorded) {
      warn(`skipped ${symbol}: ${outcome.reason}`);
      continue;
    }
    const recorded = await loadDemoFixture(config, move);
    if (!hasSilentSection(recorded.evidence)) {
      throw new Error(`${symbol} was recorded without the Angler check: the set is not usable`);
    }
    warn(`recorded ${symbol}: no news in the Angler feed in the silent window`);
    const next: Manifest = {
      ...manifest,
      tokens: [
        ...manifest.tokens,
        { symbol, mint, coingeckoId: coingeckoId ?? null, silent: true },
      ],
    };
    await writeJson(staging, MANIFEST_FILE, next);
    return next;
  }
  throw new NothingRecordedError('No mover with an empty Angler feed in the silent window');
}
