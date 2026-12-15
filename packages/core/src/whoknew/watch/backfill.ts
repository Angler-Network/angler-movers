import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { NewsEvent, NewsLog } from '../../arrival/index.ts';
import type { Config } from '../../config/config.ts';
import type { ArrivedNews } from '../../sources/angler/index.ts';
import type { ApiNewsPage } from '../../sources/angler/schema.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { formatSchema, NOTE_FORMATS } from '../../store/format.ts';
import { errorName } from '../../util/error-name.ts';
import { writeFileAtomic } from '../../util/files/atomic-file.ts';
import { isMissingFile } from '../../util/files/fs-error.ts';
import { MS_PER_HOUR } from '../../util/time.ts';
import type { Analyzer } from '../analysis/analyzer.ts';
import { whoKnewNoteId } from '../note-schema.ts';
import type { WhoKnewStore } from '../note-store.ts';

const HOURS_PER_DAY = 24;

const progressSchema = z.object({
  /** News items whose events were read and analysed. */
  news: z.array(z.number().int()),
  /** The note format those items were decided under: a later format decides them again. */
  format: formatSchema,
  /** The linking rules they were decided under: see `LINK_RULES`. */
  rules: z.number().int().nonnegative().default(0),
});

/**
 * The version of the rules that link a news item to a token, for the backfill only. A change that
 * links more items (a name matched whatever joins its parts) raises it: the items are read again,
 * and an event whose note is stored is skipped at the cost of one store read, so the notes already
 * written stay. A change of what a note says raises `NOTE_FORMATS.whoknew` instead.
 */
const LINK_RULES = 2;

export interface BackfillDeps {
  config: Config;
  source: CoingeckoSource;
  /** The calls made so far to CoinGecko, from a counting transport. */
  calls: () => number;
  /** The Angler news of one coin in a window. */
  news: (symbol: string, from: Date, to: Date) => Promise<ApiNewsPage>;
  fromApiItem: (item: ApiNewsPage['items'][number]) => ArrivedNews | undefined;
  readEvents: (news: ArrivedNews) => Promise<NewsEvent[]>;
  analyzer: Analyzer;
  store: WhoKnewStore;
  log: NewsLog;
  now: () => number;
}

export interface BackfillResult {
  /** News items of the window about the coins read. */
  items: number;
  /** Items read before this run, which a restart does not read again. */
  alreadyDone: number;
  events: number;
  written: number;
  /** Events whose note was stored before: by an earlier run or by the watcher. */
  alreadyStored: number;
  /** Each event that got no note, with the reason. */
  unwritten: { newsId: number; symbol: string; reason: string }[];
  calls: number;
  stoppedByBudget: boolean;
}

async function readProgress(path: string): Promise<Set<number>> {
  try {
    const progress = progressSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    return progress.format === NOTE_FORMATS.whoknew && progress.rules === LINK_RULES
      ? new Set(progress.news)
      : new Set();
  } catch (error) {
    if (!isMissingFile(error)) throw error;
    return new Set();
  }
}

/**
 * Writes a Who knew note for each news item of the last `days` days about a coin of the Solana
 * category, with the same rules as the watcher and the trades range route, oldest news first so a
 * story is merged into its first item. It stops once it has made `maxCalls` calls to CoinGecko and
 * keeps what it has done in a file, so a rerun goes on where it stopped and reads nothing twice.
 */
export async function backfillWhoKnew(
  deps: BackfillDeps,
  { days, maxCalls, signal }: { days: number; maxCalls: number; signal?: AbortSignal | undefined },
): Promise<BackfillResult> {
  const { config, source, analyzer, store, log } = deps;
  const progressPath = join(config.dataDir, config.whoKnew.backfillFile);
  const done = await readProgress(progressPath);
  const to = new Date(deps.now());
  const from = new Date(to.getTime() - days * HOURS_PER_DAY * MS_PER_HOUR);

  const coins = (await source.markets()).data;
  const byId = new Map<number, ArrivedNews>();
  const sliceMs = config.whoKnew.backfillSliceDays * HOURS_PER_DAY * MS_PER_HOUR;
  for (const coin of coins) {
    for (let start = from.getTime(); start < to.getTime(); start += sliceMs) {
      const end = new Date(Math.min(start + sliceMs, to.getTime()));
      const page = await deps
        .news(coin.symbol.toUpperCase(), new Date(start), end)
        .catch((error: unknown) => {
          log.warn(`backfill: news of ${coin.symbol} not read (${errorName(error)})`);
          return undefined;
        });
      for (const item of page?.items ?? []) {
        const news = deps.fromApiItem(item);
        if (news && news.coins.length > 0) byId.set(news.id, news);
      }
    }
  }
  // The last hours first, so a budget spent on old news never leaves today without notes; oldest
  // first within each part, so a story is still merged into its first item.
  const recentFrom = to.getTime() - config.whoKnew.backfillRecentHours * MS_PER_HOUR;
  const oldestFirst = [...byId.values()].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
  const isRecent = (news: ArrivedNews) => Date.parse(news.publishedAt) >= recentFrom;
  const items = [...oldestFirst.filter(isRecent), ...oldestFirst.filter((news) => !isRecent(news))];
  const result: BackfillResult = {
    items: items.length,
    alreadyDone: items.filter((news) => done.has(news.id)).length,
    events: 0,
    written: 0,
    alreadyStored: 0,
    unwritten: [],
    calls: 0,
    stoppedByBudget: false,
  };

  for (const news of items) {
    if (signal?.aborted) break;
    if (done.has(news.id)) continue;
    if (deps.calls() >= maxCalls) {
      result.stoppedByBudget = true;
      break;
    }
    const events = await deps.readEvents(news).catch((error: unknown) => {
      log.warn(`backfill: news ${news.id} not read (${errorName(error)})`);
      return undefined;
    });
    if (events === undefined) continue;
    let complete = true;
    for (const event of events) {
      result.events++;
      if (await store.get(whoKnewNoteId(event.newsId, event.mint))) {
        result.alreadyStored++;
        continue;
      }
      if (deps.calls() >= maxCalls) {
        result.stoppedByBudget = true;
        complete = false;
        break;
      }
      const skip = (reason: string) =>
        result.unwritten.push({ newsId: event.newsId, symbol: event.symbol, reason });
      try {
        const note = await analyzer.analyze(event, skip);
        if (note) {
          await store.save(note);
          result.written++;
        }
      } catch (error) {
        log.warn(
          `backfill: ${event.symbol} news ${event.newsId} not written (${errorName(error)})`,
        );
        skip(`the analysis failed (${errorName(error)})`);
      }
    }
    if (!complete) break;
    done.add(news.id);
    await writeFileAtomic(
      progressPath,
      `${JSON.stringify({ news: [...done], format: NOTE_FORMATS.whoknew, rules: LINK_RULES })}\n`,
    );
  }
  result.calls = deps.calls();
  return result;
}
