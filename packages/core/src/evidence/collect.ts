import type { Config } from '../config.ts';
import type { Evidence, Move } from '../model.ts';
import { collectSilent, type SilentSettings } from '../silent/index.ts';
import type { NewsSource } from '../sources/angler/index.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import type { ChainSource } from '../sources/solana/index.ts';
import { attempt, type Context } from './attempt.ts';
import { chainItems } from './chain-items.ts';
import { numberEvidence } from './draft.ts';
import { collectCoingecko } from './fetch-coingecko.ts';
import { newsItems } from './news-items.ts';
import { MS_PER_HOUR, WINDOWS } from './window.ts';

export type EvidenceSources = {
  coingecko: CoingeckoSource;
  chain: ChainSource;
  news: NewsSource;
};

export type CollectOptions = {
  now?: () => Date;
  /** Adds the silent-mover items to a move with no news in the Angler feed. Without it, none. */
  silent?: SilentSettings;
  /** Receives the provider, the call and the error kind of a failure, never an error message. */
  warn?: (message: string) => void;
};

async function collectChain(move: Move, source: ChainSource, ctx: Context) {
  const facts = await attempt('solana', 'chain', ctx, () => source.tokenFacts(move.token.mint));
  return facts ? chainItems(facts) : [];
}

async function collectNews(
  move: Move,
  source: NewsSource,
  limits: Config['evidence'],
  ctx: Context,
) {
  const to = new Date(move.detectedAt);
  const from = new Date(to.getTime() - WINDOWS[move.window].hours * MS_PER_HOUR);
  const news = await attempt('angler', 'news', ctx, () =>
    source.newsForCoin(move.token.symbol, from, to),
  );
  return news ? newsItems(news, ctx.at, limits) : [];
}

/**
 * Collects the facts about one move from the three sources. A source that fails drops its items; the
 * rest are numbered e1..eN with no gap.
 */
export async function collectEvidence(
  move: Move,
  sources: EvidenceSources,
  limits: Config['evidence'],
  options: CollectOptions = {},
): Promise<Evidence[]> {
  const { now = () => new Date(), warn = console.warn, silent } = options;
  const ctx: Context = { at: now().toISOString(), warn };
  const [coingecko, chain, news] = await Promise.all([
    collectCoingecko(move, sources.coingecko, limits, ctx),
    collectChain(move, sources.chain, ctx),
    collectNews(move, sources.news, limits, ctx),
  ]);
  const silentItems = silent
    ? await collectSilent({
        move,
        settings: silent,
        news: sources.news,
        coingecko: sources.coingecko,
        pools: coingecko.pools,
        ctx,
      })
    : [];
  return numberEvidence([...coingecko.drafts, ...chain, ...news, ...silentItems], warn);
}
