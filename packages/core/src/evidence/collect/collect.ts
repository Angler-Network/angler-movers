import type { SubjectField } from '../../arrival/subject/subject-match.ts';
import type { Config } from '../../config/config.ts';
import type { Evidence, Move } from '../../data-model.ts';
import {
  type NewsItem,
  NewsNotReadError,
  type NewsSource,
  type NewsText,
  newsRequest,
} from '../../sources/angler/index.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import type { ChainSource } from '../../sources/solana/index.ts';
import { MS_PER_HOUR, MS_PER_SEC } from '../../util/time.ts';
import { chainItems } from '../items/chain-items.ts';
import { candleSeconds, splitCandles, WINDOWS } from '../items/window.ts';
import { collectNameNews, type NameNewsSettings } from '../news/name-news.ts';
import { newsItems } from '../news/news-items.ts';
import { bySubject, feedBySubject } from '../news/news-subject.ts';
import {
  collectSilent,
  feedUnreadItems,
  leftOutItems,
  type SilentSettings,
  unreadReason,
} from '../silent/index.ts';
import { splitItems } from '../split/items.ts';
import { attempt, type Context } from './attempt.ts';
import { collectHolderTypes } from './collect-holders.ts';
import { type EvidenceDraft, numberEvidence } from './draft.ts';
import {
  collectCategory,
  collectCoingecko,
  collectInsights,
  collectMarket,
} from './fetch-coingecko.ts';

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
  /** Splits the move around each news item, from minute candles of the top pool. Without it, no split. */
  split?: { flatPct: number };
};

/**
 * One read of minute candles of the top pool over the move window, and the split of the move around
 * each news item that has a publication time. No news, no pool or no candles: no items.
 */
async function collectSplit(
  move: Move,
  source: CoingeckoSource,
  pool: string | undefined,
  news: readonly EvidenceDraft[],
  published: ReadonlyMap<string, string>,
  flatPct: number,
  ctx: Context,
): Promise<EvidenceDraft[]> {
  if (!pool || !news.some((item) => item.kind === 'news' && published.has(item.source.url))) {
    return [];
  }
  const spec = splitCandles(move.window);
  const response = await attempt('coingecko', 'ohlcv', ctx, () => source.ohlcv(pool, spec));
  if (!response) return [];
  const candleMs = candleSeconds(spec.timeframe, spec.aggregate) * MS_PER_SEC;
  const to = Date.parse(move.detectedAt);
  return splitItems(
    news,
    published,
    {
      candles: response.data.data.attributes.ohlcv_list.map(([at, , , , close]) => ({
        at: at * MS_PER_SEC,
        close,
      })),
      candleMs,
      response,
      text: `${spec.aggregate}-minute candles of the top pool`,
    },
    { from: to - WINDOWS[move.window].hours * MS_PER_HOUR, to, at: ctx.at, flatPct },
  );
}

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
  /** When each article of the news items was published, by its address: the split of the move reads it. */
  published: ReadonlyMap<string, string>;
  /** The feed answered. When it did not, the note says the news is not checked, so no other news is added. */
  read: boolean;
};

const publishedOf = (items: readonly NewsItem[] = []) =>
  new Map(items.map((item) => [item.url, item.publishedAt]));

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
    const about = news ? bySubject(news, symbol, subjectFields).about : [];
    return {
      drafts: newsItems(about, ctx.at, limits),
      about: undefined,
      unreadReason: undefined,
      published: publishedOf(about),
      read: news !== undefined,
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
    published: publishedOf(split?.linked.filter(inWindow)),
    read: feed !== undefined,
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
  const nameNews =
    options.nameNews && news.read
      ? await collectNameNews(
          move,
          sources.news,
          options.nameNews,
          limits,
          new Set(news.drafts.map((draft) => draft.source.url)),
          ctx,
        )
      : { drafts: [], published: new Map<string, string>() };
  const nameItems = nameNews.drafts;
  const splitDrafts = options.split
    ? await collectSplit(
        move,
        sources.coingecko,
        coingecko.top?.attributes.address,
        [...news.drafts, ...nameItems],
        new Map([...news.published, ...nameNews.published]),
        options.split.flatPct,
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
  const holderTypes = await collectHolderTypes(
    move,
    sources.chain,
    sources.coingecko,
    coingecko,
    ctx,
  );
  return numberEvidence(
    // The items added after the drafts were recorded come last, so the ids those drafts cite stay the same.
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
      ...splitDrafts,
      ...holderTypes,
    ],
    warn,
  );
}
