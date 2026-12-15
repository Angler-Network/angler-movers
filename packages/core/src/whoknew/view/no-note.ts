import { mapSymbol } from '../../arrival/feed/map-token.ts';
import type { Config } from '../../config/config.ts';
import { feedBySubject } from '../../evidence/news/news-subject.ts';
import { unreadReason } from '../../evidence/silent/index.ts';
import { UnknownTokenError } from '../../note-pipeline/resolve.ts';
import type { NewsSource } from '../../sources/angler/index.ts';
import { type CoingeckoSource, isMissing, tokenSymbol } from '../../sources/coingecko/index.ts';
import { base58Address } from '../../util/address.ts';
import { stablecoinCategory } from '../../util/stablecoin.ts';
import { MS_PER_SEC, SEC_PER_HOUR } from '../../util/time.ts';

/** Most news ids named in an answer: enough to pick one, short enough to read. */
const NAMED_IDS = 5;

type Looked = { symbol: string } | { answer: string };

/**
 * The token a query names, or why CoinGecko knows none: a symbol the arrival maps, or a mint CoinGecko
 * lists. A coin of its own chain (SOL, BTC) has no mint to read, whether it is named by symbol or by
 * the wrapped mint that CoinGecko lists under the same symbol.
 */
async function lookup(config: Config, source: CoingeckoSource, query: string): Promise<Looked> {
  const isMint = base58Address.safeParse(query).success;
  let symbol: string;
  if (isMint) {
    try {
      symbol = (await source.token(query)).data.data.attributes.symbol.toUpperCase();
    } catch (error) {
      if (isMissing(error)) {
        return { answer: `CoinGecko lists no Solana token with the mint ${query}.` };
      }
      throw error;
    }
  } else {
    if (!tokenSymbol.safeParse(query).success) {
      throw new UnknownTokenError(
        `"${query}" is not a token symbol (letters and digits), a Solana mint (base58, 32 to 44 characters) or a news id (digits).`,
      );
    }
    symbol = query.toUpperCase();
  }
  const mapping = await mapSymbol(
    source,
    symbol,
    config.coingecko.network,
    stablecoinCategory(config.coingecko.stablecoinCategorySuffix),
    config.detector.lookupConcurrency,
    undefined,
    config.coingecko.nativeCoin,
  );
  if ('token' in mapping) return { symbol };
  if (mapping.kind === 'no Solana mint') {
    return {
      answer: `${symbol} is the coin of its own chain and has no Solana mint, so there are no Solana pool trades to read and Who knew cannot write a note for it.`,
    };
  }
  if (isMint) return { symbol };
  return {
    answer:
      mapping.kind === 'no ranked CoinGecko coin'
        ? `CoinGecko has no ranked coin with the symbol ${symbol}, so there is no such token to look up.`
        : `CoinGecko lists ${symbol}, but Who knew cannot use it: ${mapping.skip}.`,
  };
}

/** Who reads the answer: the terminal names the subject rule and the commands, a web page says it in plain words. */
export type Audience = 'terminal' | 'web';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Why a token has no stored Who knew note, as one answer: the token is unknown to CoinGecko, or the
 * Angler feed holds no item about it that passes the subject rule, or it holds some and none has a
 * note yet (the ids are named). The feed is the one the move notes read, over the silent window. It
 * says "no item in the Angler feed", never "no news exists". Throws for a query that names no token
 * at all (not a symbol, a mint or a news id) and for a failure that is not an answer.
 */
export async function noNoteAnswer(
  config: Config,
  deps: { coingecko: CoingeckoSource; news: NewsSource },
  query: string,
  now: Date = new Date(),
  audience: Audience = 'terminal',
): Promise<string> {
  const none = `No stored Who knew note for ${query}.`;
  const looked = await lookup(config, deps.coingecko, query);
  if ('answer' in looked) return `${none} ${looked.answer}`;
  const { symbol } = looked;
  const windowSec = config.silent.newsWindowSec;
  const window = `the last ${plural(Math.round(windowSec / SEC_PER_HOUR), 'hour', 'hours')}`;
  const from = new Date(now.getTime() - windowSec * MS_PER_SEC);
  let feed: Awaited<ReturnType<NewsSource['newsFeed']>> | undefined;
  let failure: unknown;
  try {
    feed = await deps.news.newsFeed(symbol, from, now);
  } catch (error) {
    failure = error;
  }
  if (!feed) {
    return `${none} The Angler feed could not be read, so the news for ${symbol} is not checked: ${unreadReason(failure)}`;
  }
  const { about, leftOut } = feedBySubject(feed, symbol, config.arrival.subjectFields);
  const passing = [...about].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  if (passing.length === 0) {
    const mention =
      leftOut.length > 0
        ? ` ${plural(leftOut.length, 'item tags', 'items tag')} it but only mention${leftOut.length === 1 ? 's' : ''} it or ${leftOut.length === 1 ? 'is' : 'are'} about another asset.`
        : '';
    return audience === 'web'
      ? `${none} The Angler feed holds no news item in ${window} that is about ${symbol} itself.${mention} Check again later: a note appears when such news arrives.`
      : `${none} The Angler feed holds no item about ${symbol} in ${window} that passes the subject rule.${mention} A note is written when such an item arrives (movers whoknew watch).`;
  }
  const named = passing
    .slice(0, NAMED_IDS)
    .map((item) => `${item.id} (published ${item.publishedAt})`)
    .join(', ');
  const more = passing.length > NAMED_IDS ? `, and ${passing.length - NAMED_IDS} more` : '';
  return audience === 'web'
    ? `${none} The Angler feed holds ${plural(passing.length, 'news item', 'news items')} about ${symbol} in ${window}, none with a note yet: news ${named}${more}. Check again later: a note appears once the agent has analysed one.`
    : `${none} The Angler feed holds ${plural(passing.length, 'item', 'items')} about ${symbol} in ${window} that pass the subject rule, none with a stored note: news ${named}${more}. movers whoknew <news-id> analyses one now; movers whoknew watch writes notes as news arrives.`;
}
