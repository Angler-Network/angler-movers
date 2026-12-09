import type { ArrivedNews } from '../sources/angler/index.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { type EntitySkipKind, entitySkip } from './entities.ts';
import type { NewsEventHandler, NewsLog } from './event.ts';
import { type MapSkip, mapSymbol } from './map-token.ts';
import { type SeenStore, seenKey } from './seen.ts';
import { namedAnywhere, type SubjectField, subjectMatch } from './subject.ts';
import { languageName } from './translation.ts';

export interface ProcessorDeps {
  source: CoingeckoSource;
  network: string;
  /** The category names of a stablecoin: a skipped coin of one says so. */
  stablecoin: RegExp;
  lookupConcurrency: number;
  /** Where the coin's name or symbol must stand for the coin to be the subject. Empty: any tagged coin. */
  subjectFields: readonly SubjectField[];
  seen: SeenStore;
  emit: NewsEventHandler;
  log: NewsLog;
  /** Reads the ingest time and the `late` flag that a realtime message lacks. Absent in demo mode. */
  detail?: ((id: number) => Promise<ArrivedNews | undefined>) | undefined;
}

export type SkipKind =
  | MapSkip
  | EntitySkipKind
  | 'flagged late'
  | 'no coin name from Angler'
  | 'mentioned in passing'
  | 'not the subject';

/** What became of one tag of a news item (or of the whole item, when it was decided before). */
export type Decision = { kind: 'event' } | { kind: 'known' } | { kind: 'skip'; reason: SkipKind };

export type NewsProcessor = (news: ArrivedNews) => Promise<Decision[]>;

/**
 * Handles one news item: each coin tag that maps to a Solana mint becomes one event. Every decision
 * (event, skipped tag, late item) is stored, so the realtime channel, the poll and a restart never
 * repeat it. A failure that is not a decision (a timeout) stores nothing, and the next poll retries.
 */
export function createProcessor(deps: ProcessorDeps): NewsProcessor {
  const { source, network, stablecoin, lookupConcurrency, subjectFields, seen, emit, log, detail } =
    deps;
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
    let detailed = false;
    let known = news;
    for (const symbol of pending) {
      const name = news.coinNames?.[symbol];
      if (news.coinNames && !name) {
        await skip(symbol, 'no coin name from Angler', 'Angler names no coin for the tag');
        continue;
      }
      const ambiguous = subjectFields.length > 0 ? entitySkip(news, symbol, name) : undefined;
      if (ambiguous) {
        await skip(symbol, ambiguous.kind, ambiguous.reason);
        continue;
      }
      const match = subjectMatch(news, symbol, name, subjectFields);
      if (subjectFields.length > 0 && !match) {
        if (namedAnywhere(news, symbol, name)) {
          await skip(
            symbol,
            'mentioned in passing',
            'mentioned in passing, not in the title or the first sentence of the summary',
          );
        } else {
          await skip(symbol, 'not the subject', 'not the subject');
        }
        continue;
      }
      const mapping = await mapSymbol(source, symbol, network, stablecoin, lookupConcurrency, name);
      if ('skip' in mapping) {
        await skip(symbol, mapping.kind, mapping.skip);
        continue;
      }
      if (known.late === undefined && detail && !detailed) {
        detailed = true;
        known = (await detail(news.id)) ?? known;
      }
      if (known.late) return skipLate();
      // Saved before the handler runs: a crash in a slow handler must not emit the event twice.
      await decide(symbol);
      decisions.push({ kind: 'event' });
      try {
        await emit({
          newsId: news.id,
          title: news.title,
          titleTranslated: news.titleTranslated,
          language: news.titleTranslated ? languageName(news.lang) : undefined,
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
