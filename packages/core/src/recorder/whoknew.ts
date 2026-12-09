import { eventsOfNews, type NewsEvent, soleSubject } from '../arrival/index.ts';
import type { Config } from '../config.ts';
import { errorName } from '../error-name.ts';
import { readFixture } from '../fixtures.ts';
import { MANIFEST_FILE, type Manifest, readManifest } from '../manifest.ts';
import { emptyBuffer } from '../prenews/index.ts';
import { newsFixtureFile } from '../sources/angler/fixture-name.ts';
import type { ArrivedNews } from '../sources/angler/index.ts';
import { fromApiItem } from '../sources/angler/index.ts';
import { type ApiNewsPage, apiNewsPageSchema } from '../sources/angler/schema.ts';
import { coingeckoSource } from '../sources/coingecko/index.ts';
import { MS_PER_HOUR, MS_PER_SEC, SEC_PER_HOUR } from '../time.ts';
import { finish, prepare } from '../whoknew/build.ts';
import { createWhoKnew } from '../whoknew/index.ts';
import { recordReads, recordTransfers } from './reads.ts';
import { NothingRecordedError } from './run.ts';
import { removeFiles, writeJson } from './staging.ts';
import type { LiveSources } from './token.ts';

export type WhoKnewLive = LiveSources & {
  /** The newest items of the whole feed between `from` and `to`, with their tags and coin names. */
  recentNews: (from: Date, to: Date, limit: number) => Promise<ArrivedNews[]>;
};

export type WhoKnewRunOptions = { now: Date; warn: (message: string) => void };

/** The page of the demo news source: the items already recorded for the symbol, plus the event's. */
function mergedPage(old: ApiNewsPage | undefined, page: ApiNewsPage): ApiNewsPage {
  const known = new Set(page.items.map((item) => item.id));
  return { items: [...page.items, ...(old?.items ?? []).filter((item) => !known.has(item.id))] };
}

/** The news of the coins of the Solana category and the newest items of the feed since `from`, newest first, each item once. */
async function newsAbout(
  live: WhoKnewLive,
  from: Date,
  to: Date,
  limit: number,
  warn: (m: string) => void,
) {
  const { data: coins } = await live.coingecko.markets();
  const byId = new Map<number, ArrivedNews>();
  for (const coin of coins) {
    const symbol = coin.symbol.toUpperCase();
    if (!newsFixtureFile(symbol)) continue;
    const page = await live.news(symbol, from, to).catch(() => undefined);
    for (const item of page?.items ?? []) {
      const news = fromApiItem(item);
      if (news) byId.set(news.id, news);
    }
  }
  // A page holds the newest items only: read the feed an hour at a time to reach the whole range.
  const feed: ArrivedNews[] = [];
  for (let end = to.getTime(); end > from.getTime(); end -= MS_PER_HOUR) {
    const start = Math.max(from.getTime(), end - MS_PER_HOUR);
    feed.push(...(await live.recentNews(new Date(start), new Date(end), limit).catch(() => [])));
  }
  for (const news of feed) if (news.coins.length > 0) byId.set(news.id, news);
  warn(
    `news: ${byId.size} items about ${coins.length} category coins and ${feed.length} items of the feed since ${from.toISOString()}`,
  );
  return [...byId.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

/**
 * Adds the "Who knew?" event to the set in `config.fixturesDir` (a copy of the committed set) and
 * keeps every token in it. News about the coins of the Solana category is read for the last
 * `whoknewLookbackHours` hours, then for twice that, and so on up to `whoknewLookbackSteps` times
 * (never past the 24 hours the trades route reaches). For an item that maps to a Solana token the
 * arrival's rules apply (the Angler coin name, the subject rule). The trades and candles of its
 * pools are read live and written as they were read. Events are ranked by the USD bought before
 * the publication in all pools, then by buyer wallets, after the events whose news has no other
 * primary subject; an event under `whoknewMinBuyUsd` is not recorded. The first step with a qualifying event wins, and the best of it is kept when demo
 * mode, on those files alone, writes a note with a buyer and the price after. Throws when no step
 * has one.
 */
export async function recordWhoKnew(
  demoConfig: Config,
  live: WhoKnewLive,
  { now, warn }: WhoKnewRunOptions,
): Promise<Manifest> {
  const staging = demoConfig.fixturesDir;
  if (!staging) throw new Error('The recorder writes to a staging directory: fixturesDir is unset');
  // The trades are read with the recorder's large-trades threshold; the manifest keeps it.
  const config: Config = {
    ...demoConfig,
    prenews: { ...demoConfig.prenews, largeTradeUsd: demoConfig.recorder.whoknewLargeTradeUsd },
  };
  const manifest = await readManifest(staging);
  const { whoknewLookbackHours, whoknewLookbackSteps, whoknewMinBuyUsd, whoknewMaxNews } =
    config.recorder;
  const maxHours = Math.min(
    whoknewLookbackHours * whoknewLookbackSteps,
    config.coingecko.tradesLookbackSec / SEC_PER_HOUR,
  );
  const log = { info: warn, warn, debug: warn };
  const everything = await newsAbout(
    live,
    new Date(now.getTime() - maxHours * MS_PER_HOUR),
    now,
    config.arrival.pollLimit,
    warn,
  );
  const tried = new Set<number>();

  for (
    let hours = whoknewLookbackHours;
    ;
    hours = Math.min(hours + whoknewLookbackHours, maxHours)
  ) {
    const from = now.getTime() - hours * MS_PER_HOUR;
    const items = everything.filter(
      (news) =>
        news.coins.length > 0 && Date.parse(news.publishedAt) >= from && !tried.has(news.id),
    );
    warn(`step ${hours} h: ${items.length} new items`);
    const attempts: Attempt[] = [];
    for (const news of items.slice(0, whoknewMaxNews)) {
      tried.add(news.id);
      const reads = recordReads(live.coingecko);
      const transfers = recordTransfers(live.rpc);
      const events = await eventsOfNews(config, news, log, reads.source).catch(() => []);
      for (const event of events) {
        const score = await scoreOf(config, event, { reads, transfers }, { now, warn });
        if (score) {
          const sole = soleSubject(news, event.symbol, event.coinName);
          attempts.push({ event, reads, transfers, sole, ...score });
        }
      }
    }
    const best = attempts
      .filter(({ usd }) => usd >= whoknewMinBuyUsd)
      .sort((a, b) => Number(b.sole) - Number(a.sole) || b.usd - a.usd || b.wallets - a.wallets);
    warn(
      `step ${hours} h: ${attempts.length} events with trade data, ${best.length} bought at least ${whoknewMinBuyUsd} USD before publication`,
    );
    for (const attempt of best) {
      const kept = await record(config, live, attempt, { now, warn }, manifest);
      if (kept) return kept;
    }
    if (hours >= maxHours) break;
  }
  throw new NothingRecordedError(
    `No news about a Solana token (as its subject) has ${whoknewMinBuyUsd} USD of buys before it in the last ${maxHours} hours`,
  );
}

interface Attempt {
  event: NewsEvent;
  reads: ReturnType<typeof recordReads>;
  transfers: ReturnType<typeof recordTransfers>;
  /** No other asset is a primary subject of the news in Angler's entities: the token is what it is about. */
  sole: boolean;
  /** USD bought before the publication, all pools. */
  usd: number;
  wallets: number;
}

/** What a live read of the event buys before the publication, or undefined with no note or no price after. */
async function scoreOf(
  config: Config,
  event: NewsEvent,
  { reads, transfers }: Pick<Attempt, 'reads' | 'transfers'>,
  { now, warn }: WhoKnewRunOptions,
): Promise<{ usd: number; wallets: number } | undefined> {
  const deps = {
    config,
    source: reads.source,
    transfers: transfers.source,
    warn,
    now: () => now.getTime(),
  };
  try {
    const prepared = await prepare(event, emptyBuffer(), deps);
    const note = await finish(event, prepared, emptyBuffer(), deps);
    if (!note) return undefined;
    const usd = note.evidence
      .filter((item) => item.label.startsWith('Buy volume before publication'))
      .reduce((sum, item) => sum + Number(item.value), 0);
    const wallets = note.evidence.filter(
      (item) =>
        item.label.startsWith('Largest buyer before publication') &&
        item.label.endsWith(': wallet'),
    ).length;
    const after = note.evidence.some(
      (item) => item.label === 'Pool price change after publication',
    );
    warn(
      `${event.symbol} (news ${event.newsId}): ${usd.toFixed(2)} USD bought before publication, ${wallets} buyer wallets, price after: ${after ? 'yes' : 'no'}`,
    );
    return after ? { usd, wallets } : undefined;
  } catch (error) {
    warn(`skipped ${event.symbol}: ${errorName(error)}`);
    return undefined;
  }
}

async function record(
  config: Config,
  live: LiveSources,
  { event, reads, transfers }: Attempt,
  { now, warn }: WhoKnewRunOptions,
  manifest: Manifest,
): Promise<Manifest | undefined> {
  const staging = config.fixturesDir ?? '';
  const pad = config.recorder.whoknewNewsPadSec * MS_PER_SEC;
  const at = Date.parse(event.publishedAt);
  const page = await live.news(event.symbol, new Date(at - pad), new Date(at + pad));
  const newsPath = newsFixtureFile(event.symbol);
  if (!page?.items.some((item) => item.id === event.newsId) || !newsPath) {
    warn(`skipped ${event.symbol}: the news page of its coin does not hold the item`);
    return undefined;
  }

  const written = [...reads.files.keys()].map((path) => `coingecko/${path}`);
  for (const [path, json] of reads.files) await writeJson(staging, `coingecko/${path}`, json);
  for (const [path, json] of transfers.files) {
    await writeJson(staging, path, json);
    written.push(path);
  }
  const old = await readFixture(staging, `angler/${newsPath}`, apiNewsPageSchema).catch(
    () => undefined,
  );
  await writeJson(staging, `angler/${newsPath}`, mergedPage(old, page));
  written.push(`angler/${newsPath}`);
  const next: Manifest = {
    ...manifest,
    whoknew: {
      newsId: event.newsId,
      symbol: event.symbol,
      mint: event.mint,
      recordedAt: now.toISOString(),
      largeTradeUsd: config.prenews.largeTradeUsd,
    },
  };
  await writeJson(staging, MANIFEST_FILE, next);

  const reason = await missing(config, event, warn);
  if (!reason) {
    warn(`recorded the Who knew event: news ${event.newsId} about ${event.symbol}`);
    return next;
  }
  warn(`skipped ${event.symbol}: ${reason}`);
  await removeFiles(staging, written);
  await writeJson(staging, MANIFEST_FILE, manifest);
  return undefined;
}

/** Why demo mode, on the staged files alone, does not write the note: a buyer wallet and the price after. Undefined when it does. */
async function missing(config: Config, event: NewsEvent, warn: (m: string) => void) {
  try {
    const notes = await createWhoKnew(config, coingeckoSource(config), warn).find(
      String(event.newsId),
    );
    const note = notes.find((candidate) => candidate.token.mint === event.mint);
    if (!note) return 'no note for the token';
    const has = (label: string) => note.evidence.some((item) => item.label.includes(label));
    if (!has('Largest buyer before publication')) {
      const data = note.evidence.filter((item) => item.label.startsWith('Range the trade data'));
      const first = note.evidence.filter((item) => item.label.startsWith('First trade used'));
      return `no buyer wallet before publication (published ${event.publishedAt}; data ${data.map((i) => i.value).join(' | ')}; first trade ${first.map((i) => i.value).join(' | ')})`;
    }
    if (!has('Pool price change after publication')) return 'no whole candle after publication';
    return undefined;
  } catch (error) {
    return `demo analysis failed (${errorName(error)})`;
  }
}
