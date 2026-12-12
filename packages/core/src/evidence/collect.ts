import type { SubjectField } from '../arrival/subject.ts';
import type { Config } from '../config.ts';
import type { Evidence, Move } from '../model.ts';
import {
  collectSilent,
  feedUnreadItems,
  leftOutItems,
  type SilentSettings,
  unreadReason,
} from '../silent/index.ts';
import {
  NewsNotReadError,
  type NewsSource,
  type NewsText,
  newsRequest,
} from '../sources/angler/index.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import type { ChainSource } from '../sources/solana/index.ts';
import { MS_PER_HOUR } from '../time.ts';
import { attempt, type Context } from './attempt.ts';
import { chainItems } from './chain-items.ts';
import { type EvidenceDraft, numberEvidence } from './draft.ts';
import {
  collectCategory,
  collectCoingecko,
  collectInsights,
  collectMarket,
} from './fetch-coingecko.ts';
import { collectNameNews, type NameNewsSettings } from './name-news.ts';
import { newsItems } from './news-items.ts';
import { bySubject, feedBySubject } from './news-subject.ts';
import { WINDOWS } from './window.ts';

export type EvidenceSources = {
  coingecko: CoingeckoSource;
  chain: ChainSource;
  news: NewsSource;
};

export type CollectOptions = {
  /** Where a coin must stand in a news item for the item to be news about it (`WHOKNEW_SUBJECT_FIELDS`). */
  subjectFields: readonly SubjectField[];
  now?: () => Date;
  /**
   * Adds the silent-mover items to a move with no news in the Angler feed, and the count of the items
   * the subject rule leaves out. Without it, none of them.
   */
  silent?: SilentSettings;
  /** Adds the stories that name the token without a coin tag. Without it, none. */
  nameNews?: NameNewsSettings;
  /** Receives the provider, the call and the error kind of a failure, never an error message. */
  warn?: (message: string) => void;
};

async function collectChain(move: Move, source: ChainSource, ctx: Context) {
  const facts = await attempt('solana', 'chain', ctx, () => source.tokenFacts(move.token.mint));
  return facts ? chainItems(facts) : [];
}

type NewsPart = {
  drafts: EvidenceDraft[];
  /** The items of the feed that have the token as their subject; none when the feed was not read. */
  about: readonly NewsText[] | undefined;
  /** Why the feed was asked for with the silent check on and gave nothing: a failed call or no key. */
  unreadReason: string | undefined;
};

/**
 * One read of the Angler feed. Only the items the token is the subject of count as its news, by the
 * rule of a Who knew item; the others are left out and, with the silent check on, counted. With the
 * silent check on the read covers the longer of the move window and the silent window, and the news
 * items are cut back to the move window. A feed that cannot be read for lack of a key gives no news
 * and no warning; with a failed call, the log names the setting. Either way the note says the news
 * is not checked.
 */
async function collectNews(
  move: Move,
  source: NewsSource,
  limits: Config['evidence'],
  options: Pick<CollectOptions, 'silent' | 'subjectFields'>,
  ctx: Context,
): Promise<NewsPart> {
  const { silent, subjectFields } = options;
  const { symbol } = move.token;
  const to = new Date(move.detectedAt);
  const moveFrom = new Date(to.getTime() - WINDOWS[move.window].hours * MS_PER_HOUR);
  if (!silent) {
    const news = await attempt('angler', 'news', ctx, () =>
      source.newsForCoin(symbol, moveFrom, to),
    );
    return {
      drafts: news ? newsItems(bySubject(news, symbol, subjectFields).about, ctx.at, limits) : [],
      about: undefined,
      unreadReason: undefined,
    };
  }
  const from = new Date(Math.min(moveFrom.getTime(), to.getTime() - silent.newsWindowMs));
  let reason: string | undefined;
  const feed = await attempt('angler', 'news', ctx, () =>
    source.newsFeed(symbol, from, to).catch((error: unknown) => {
      reason = unreadReason(error);
      if (error instanceof NewsNotReadError) return undefined;
      throw error;
    }),
  );
  const split = feed && feedBySubject(feed, symbol, subjectFields);
  const inWindow = (item: NewsText) => Date.parse(item.publishedAt) >= moveFrom.getTime();
  const leftOut = split?.leftOut.filter(inWindow).length ?? 0;
  return {
    drafts: [
      ...(split ? newsItems(split.linked.filter(inWindow), ctx.at, limits) : []),
      ...(leftOut > 0
        ? leftOutItems(leftOut, newsRequest(silent.news, symbol, moveFrom, to), ctx.at)
        : []),
    ],
    about: split?.about,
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
  options: CollectOptions,
): Promise<Evidence[]> {
  const { now = () => new Date(), warn = console.warn, silent } = options;
  const ctx: Context = { at: now().toISOString(), warn };
  const [coingecko, chain, news, market, category, insights] = await Promise.all([
    collectCoingecko(move, sources.coingecko, ctx, limits),
    collectChain(move, sources.chain, ctx),
    collectNews(move, sources.news, limits, options, ctx),
    collectMarket(move, sources.coingecko, ctx),
    collectCategory(move, sources.coingecko, ctx),
    collectInsights(move, sources.coingecko, ctx, limits),
  ]);
  const nameItems = options.nameNews
    ? await collectNameNews(
        move,
        sources.news,
        options.nameNews,
        limits,
        new Set(news.drafts.map((draft) => draft.source.url)),
        ctx,
      )
    : [];
  const silentItems = silent
    ? await collectSilent({
        move,
        settings: silent,
        about: news.about,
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
    // The market, the category and the insights come last, so the ids of the items the recorded drafts cite stay the same.
    [
      ...coingecko.drafts,
      ...chain,
      ...news.drafts,
      ...nameItems,
      ...silentItems,
      ...unread,
      ...market,
      ...category,
      ...insights,
    ],
    warn,
  );
}
