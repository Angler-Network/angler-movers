import type { ArrivedNews } from '../../sources/angler/index.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import { storyKeys, type TitleKind, type TitleRule, titleKind } from '../subject/kind.ts';
import type { SubjectField } from '../subject/subject-match.ts';
import { languageName } from '../subject/translation.ts';
import { type SubjectSkipKind, subjectVerdict } from '../subject/verdict.ts';
import type { NewsEventHandler, NewsLog } from './event.ts';
import { type MapSkip, mapSymbol } from './map-token.ts';
import { type SeenStore, seenKey } from './seen.ts';

export interface ProcessorDeps {
  source: CoingeckoSource;
  network: string;
  /** The category names of a stablecoin: a skipped coin of one says so. */
  stablecoin: RegExp;
  lookupConcurrency: number;
  /** The coin of the chain itself and its wrapped mint: news about SOL reads the SOL pools. */
  nativeCoin?: { id: string; mint: string } | undefined;
  /** Where the coin's name or symbol must stand for the coin to be the subject. Empty: any tagged coin. */
  subjectFields: readonly SubjectField[];
  seen: SeenStore;
  /** Title patterns of the items that are not events. */
  titleRules: readonly TitleRule[];
  /** Seconds within which a second item of one story is merged into the first. */
  duplicateWindowSec: number;
  emit: NewsEventHandler;
  log: NewsLog;
  /** Reads the ingest time and the `late` flag that a realtime message lacks. Absent in demo mode. */
  detail?: ((id: number) => Promise<ArrivedNews | undefined>) | undefined;
}

export type SkipKind =
  | MapSkip
  | SubjectSkipKind
  | TitleKind
  | 'flagged late'
  | 'duplicate of an earlier item';

/** What became of one tag of a news item (or of the whole item, when it was decided before). */
export type Decision = { kind: 'event' } | { kind: 'known' } | { kind: 'skip'; reason: SkipKind };

export type NewsProcessor = (news: ArrivedNews) => Promise<Decision[]>;

/**
 * Handles one news item: each coin tag that maps to a Solana mint becomes one event. Every decision
 * (event, skipped tag, late item) is stored, so the realtime channel, the poll and a restart never
 * repeat it. A failure that is not a decision (a timeout) stores nothing, and the next poll retries.
 */
export function createProcessor(deps: ProcessorDeps): NewsProcessor {
  const {
    source,
    network,
    stablecoin,
    lookupConcurrency,
    nativeCoin,
    subjectFields,
    seen,
    titleRules,
    duplicateWindowSec,
    emit,
    log,
    detail,
  } = deps;
  const windowMs = duplicateWindowSec * MS_PER_SEC;
  const inFlight = new Set<number>();

  async function run(news: ArrivedNews): Promise<Decision[]> {
    const pending = [...new Set(news.coins)].filter((s) => !seen.has(seenKey(news.id, s)));
    if (pending.length === 0) return [{ kind: 'known' }];
    const decisions: Decision[] = [];
    const decide = (symbol: string) => seen.add(seenKey(news.id, symbol));
    const skip = async (symbol: string, reason: SkipKind, detail: string) => {
      log.debug(`whoknew: news ${news.id} ${symbol} skipped: ${detail}`);
      decisions.push({ kind: 'skip', reason });
      await decide(symbol);
    };
    const skipLate = async () => {
      log.debug(`whoknew: news ${news.id} skipped: flagged late`);
      for (const symbol of pending) {
        decisions.push({ kind: 'skip', reason: 'flagged late' });
        await decide(symbol);
      }
      return decisions;
    };

    if (news.late) return skipLate();
    const kind = titleKind(news.title, titleRules);
    if (kind) {
      for (const symbol of pending) await skip(symbol, kind, `the title reads as a ${kind}`);
      return decisions;
    }
    if (news.unique === false) {
      for (const symbol of pending) {
        await skip(symbol, 'duplicate of an earlier item', 'Angler says the item repeats another');
      }
      return decisions;
    }
    let detailed = false;
    let known = news;
    for (const symbol of pending) {
      const verdict = subjectVerdict(news, symbol, subjectFields);
      if (!verdict.subject) {
        await skip(symbol, verdict.kind, verdict.detail);
        continue;
      }
      const { name, match } = verdict;
      const mapping = await mapSymbol(
        source,
        symbol,
        network,
        stablecoin,
        lookupConcurrency,
        name,
        nativeCoin,
      );
      if ('skip' in mapping) {
        await skip(symbol, mapping.kind, mapping.skip);
        continue;
      }
      if (known.late === undefined && detail && !detailed) {
        detailed = true;
        known = (await detail(news.id)) ?? known;
      }
      if (known.late) return skipLate();
      if (known.unique === false) {
        await skip(symbol, 'duplicate of an earlier item', 'Angler says the item repeats another');
        continue;
      }
      const story = storyKeys(mapping.token.mint, news);
      const publishedMs = Date.parse(news.publishedAt);
      const first = [story.title, story.url].find((key) => {
        const at = seen.addedAt(key);
        return at !== undefined && Math.abs(publishedMs - at) <= windowMs;
      });
      if (first) {
        await skip(
          symbol,
          'duplicate of an earlier item',
          'the same story as an item read earlier',
        );
        continue;
      }
      await seen.add(story.title, publishedMs);
      await seen.add(story.url, publishedMs);
      // Saved before the handler runs: a crash in a slow handler must not emit the event twice.
      await decide(symbol);
      decisions.push({ kind: 'event' });
      try {
        await emit({
          newsId: news.id,
          title: news.title,
          titleTranslated: news.titleTranslated,
          originalTitle: news.originalTitle,
          language: news.titleTranslated ? languageName(news.lang) : undefined,
          lang: news.lang,
          summary: news.summary,
          url: news.url,
          publishedAt: news.publishedAt,
          ingestedAt: known.ingestedAt,
          mint: mapping.token.mint,
          symbol,
          coinName: name,
          match,
        });
      } catch (error) {
        log.warn(`whoknew: handler failed for news ${news.id} ${symbol}: ${reason(error)}`);
      }
    }
    return decisions;
  }

  return async (news) => {
    if (news.coins.length === 0 || inFlight.has(news.id)) return [];
    inFlight.add(news.id);
    try {
      return await run(news);
    } finally {
      inFlight.delete(news.id);
    }
  };
}

export function reason(error: unknown): string {
  return error instanceof Error ? error.message : 'unexpected error';
}
