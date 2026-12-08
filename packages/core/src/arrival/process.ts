import type { ArrivedNews } from '../sources/angler/index.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { entitySkip } from './entities.ts';
import type { NewsEventHandler, NewsLog } from './event.ts';
import { mapSymbol } from './map-token.ts';
import { type SeenStore, seenKey } from './seen.ts';
import { namedAnywhere, type SubjectField, subjectMatch } from './subject.ts';

export interface ProcessorDeps {
  source: CoingeckoSource;
  network: string;
  lookupConcurrency: number;
  /** Where the coin's name or symbol must stand for the coin to be the subject. Empty: any tagged coin. */
  subjectFields: readonly SubjectField[];
  seen: SeenStore;
  emit: NewsEventHandler;
  log: NewsLog;
  /** Reads the ingest time and the `late` flag that a realtime message lacks. Absent in demo mode. */
  detail?: ((id: number) => Promise<ArrivedNews | undefined>) | undefined;
}

export type NewsProcessor = (news: ArrivedNews) => Promise<void>;

/**
 * Handles one news item: each coin tag that maps to a Solana mint becomes one event. Every decision
 * (event, skipped tag, late item) is stored, so the realtime channel, the poll and a restart never
 * repeat it. A failure that is not a decision (a timeout) stores nothing, and the next poll retries.
 */
export function createProcessor(deps: ProcessorDeps): NewsProcessor {
  const { source, network, lookupConcurrency, subjectFields, seen, emit, log, detail } = deps;
  const inFlight = new Set<number>();

  async function run(news: ArrivedNews): Promise<void> {
    const pending = [...new Set(news.coins)].filter((s) => !seen.has(seenKey(news.id, s)));
    if (pending.length === 0) return;
    const decide = (symbol: string) => seen.add(seenKey(news.id, symbol));
    const skipLate = async () => {
      log.info(`whoknew: news ${news.id} skipped: flagged late`);
      for (const symbol of pending) await decide(symbol);
    };

    if (news.late) return skipLate();
    let detailed = false;
    let known = news;
    for (const symbol of pending) {
      const name = news.coinNames?.[symbol];
      if (news.coinNames && !name) {
        log.info(`whoknew: news ${news.id} ${symbol} skipped: Angler names no coin for the tag`);
        await decide(symbol);
        continue;
      }
      const ambiguous = subjectFields.length > 0 ? entitySkip(news, symbol, name) : undefined;
      if (ambiguous) {
        log.info(`whoknew: news ${news.id} ${symbol} skipped: ${ambiguous}`);
        await decide(symbol);
        continue;
      }
      const match = subjectMatch(news, symbol, name, subjectFields);
      if (subjectFields.length > 0 && !match) {
        const why = namedAnywhere(news, symbol, name)
          ? 'mentioned in passing, not in the title or the first sentence of the summary'
          : 'not the subject';
        log.info(`whoknew: news ${news.id} ${symbol} skipped: ${why}`);
        await decide(symbol);
        continue;
      }
      const mapping = await mapSymbol(source, symbol, network, lookupConcurrency, name);
      if ('skip' in mapping) {
        log.info(`whoknew: news ${news.id} ${symbol} skipped: ${mapping.skip}`);
        await decide(symbol);
        continue;
      }
      if (known.late === undefined && detail && !detailed) {
        detailed = true;
        known = (await detail(news.id)) ?? known;
      }
      if (known.late) return skipLate();
      // Saved before the handler runs: a crash in a slow handler must not emit the event twice.
      await decide(symbol);
      try {
        await emit({
          newsId: news.id,
          title: news.title,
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
  }

  return async (news) => {
    if (news.coins.length === 0 || inFlight.has(news.id)) return;
    inFlight.add(news.id);
    try {
      await run(news);
    } finally {
      inFlight.delete(news.id);
    }
  };
}

export function reason(error: unknown): string {
  return error instanceof Error ? error.message : 'unexpected error';
}
