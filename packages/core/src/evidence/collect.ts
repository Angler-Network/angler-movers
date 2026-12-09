import type { Config } from '../config.ts';
import type { Evidence, Move } from '../model.ts';
import {
  collectSilent,
  feedUnreadItems,
  type SilentSettings,
  unreadReason,
} from '../silent/index.ts';
import { type NewsFeed, NewsNotReadError, type NewsSource } from '../sources/angler/index.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import type { ChainSource } from '../sources/solana/index.ts';
import { MS_PER_HOUR } from '../time.ts';
import { attempt, type Context } from './attempt.ts';
import { chainItems } from './chain-items.ts';
import { type EvidenceDraft, numberEvidence } from './draft.ts';
import { collectCoingecko } from './fetch-coingecko.ts';
import { newsItems } from './news-items.ts';
import { WINDOWS } from './window.ts';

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

type NewsPart = {
  drafts: EvidenceDraft[];
  feed: NewsFeed | undefined;
  /** Why the feed was asked for with the silent check on and gave nothing: a failed call or no key. */
  unreadReason: string | undefined;
};

/**
 * One read of the Angler feed. With the silent check on it covers the longer of the move window and
 * the silent window, and the news items are cut back to the move window. A feed that cannot be read
 * for lack of a key gives no news and no warning; with a failed call, the log names the setting. Either
 * way the note says the news is not checked.
 */
async function collectNews(
  move: Move,
  source: NewsSource,
  limits: Config['evidence'],
  silent: SilentSettings | undefined,
  ctx: Context,
): Promise<NewsPart> {
  const to = new Date(move.detectedAt);
  const moveFrom = new Date(to.getTime() - WINDOWS[move.window].hours * MS_PER_HOUR);
  if (!silent) {
    const news = await attempt('angler', 'news', ctx, () =>
      source.newsForCoin(move.token.symbol, moveFrom, to),
    );
    return {
      drafts: news ? newsItems(news, ctx.at, limits) : [],
      feed: undefined,
      unreadReason: undefined,
    };
  }
  const from = new Date(Math.min(moveFrom.getTime(), to.getTime() - silent.newsWindowMs));
  let reason: string | undefined;
  const feed = await attempt('angler', 'news', ctx, () =>
    source.newsFeed(move.token.symbol, from, to).catch((error: unknown) => {
      reason = unreadReason(error);
      if (error instanceof NewsNotReadError) return undefined;
      throw error;
    }),
  );
  const inWindow = feed?.items.filter((item) => Date.parse(item.publishedAt) >= moveFrom.getTime());
  return {
    drafts: inWindow ? newsItems(inWindow, ctx.at, limits) : [],
    feed,
    unreadReason: feed === undefined ? reason : undefined,
  };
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
    collectCoingecko(move, sources.coingecko, ctx, limits.poolMinReserveUsd),
    collectChain(move, sources.chain, ctx),
    collectNews(move, sources.news, limits, silent, ctx),
  ]);
  const silentItems = silent
    ? await collectSilent({
        move,
        settings: silent,
        feed: news.feed,
        coingecko: sources.coingecko,
        pools: coingecko.pools,
        top: coingecko.top,
        holders: coingecko.holders,
        ctx,
      })
    : [];
  const unread =
    silent && news.unreadReason
      ? feedUnreadItems(silent.news.newsPageUrl, ctx.at, news.unreadReason)
      : [];
  return numberEvidence(
    [...coingecko.drafts, ...chain, ...news.drafts, ...silentItems, ...unread],
    warn,
  );
}
