import { eventsOfNews, type NewsLog } from '../arrival/index.ts';
import { type Config, ConfigError } from '../config/config.ts';
import { fetchNewsItem, type NewsSource } from '../sources/angler/index.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { fixturesRoot } from '../util/files/fixtures.ts';
import { readManifest } from '../util/files/manifest.ts';
import { HttpError } from '../util/net/http.ts';
import { type Analyzer, analyseEvents } from './analysis/analyzer.ts';
import type { WhoKnewNote } from './note-schema.ts';
import type { WhoKnewStore } from './note-store.ts';
import { type Audience, noNoteAnswer } from './view/no-note.ts';

const NOT_FOUND = 404;

export class WhoKnewNotFoundError extends Error {
  override name = 'WhoKnewNotFoundError';
}

/**
 * Live mode tells a token apart by what CoinGecko and the Angler feed hold. Demo mode analyses one
 * recorded event only: it says which, instead of promising any news id.
 */
export async function notFoundMessage(
  config: Config,
  sources: { coingecko: CoingeckoSource; news: NewsSource },
  query: string,
  audience?: Audience,
): Promise<string> {
  const found = `No stored Who knew note for ${query}.`;
  if (!config.demoMode && !/^\d+$/.test(query)) {
    return noNoteAnswer(config, sources, query, new Date(), audience);
  }
  if (!config.demoMode) {
    return `${found} Notes are written as news arrives (movers whoknew watch); movers whoknew <news-id> analyses one news item now.`;
  }
  const recorded = (await readManifest(fixturesRoot(config))).whoknew;
  return recorded
    ? `${found} Demo mode has one recorded news event: movers whoknew ${recorded.newsId}.`
    : `${found} Demo mode has no recorded news event.`;
}

/** The news item of an id, read from Angler, analysed now and stored; throws when it gives no note, with the reason. */
export async function notesFromAngler(
  config: Config,
  source: CoingeckoSource,
  analyzer: Analyzer,
  store: WhoKnewStore,
  newsId: number,
): Promise<WhoKnewNote[]> {
  const { apiKey, baseUrl } = config.angler;
  if (!apiKey) throw new ConfigError('ANGLER_API_KEY is empty: a news id is read from Angler');
  const news = await fetchNewsItem(
    { baseUrl, apiKey, timeoutMs: config.httpTimeoutMs },
    newsId,
  ).catch((error: unknown) => {
    if (error instanceof HttpError && error.status === NOT_FOUND) {
      throw new WhoKnewNotFoundError(`Angler has no news item ${newsId}.`);
    }
    throw error;
  });
  // The arrival says why it skips a tag; that is the reason to give, not a guess.
  const skipped: string[] = [];
  const arrivalLog: NewsLog = {
    info: () => undefined,
    warn: (message) => skipped.push(message.replace(/^whoknew: /, '')),
    debug: (message) => skipped.push(message.replace(/^whoknew: news \d+ /, '')),
  };
  const events = news ? await eventsOfNews(config, news, arrivalLog, source) : [];
  if (events.length === 0) {
    throw new WhoKnewNotFoundError(
      skipped.length > 0
        ? `News item ${newsId} gave no token to analyse: ${skipped.join('; ')}.`
        : `News item ${newsId} is tagged with no coin, so there is nothing to analyse.`,
    );
  }
  const noNote: string[] = [];
  const notes = await analyseEvents(analyzer, events, (reason) => noNote.push(reason));
  if (notes.length === 0) {
    throw new WhoKnewNotFoundError(`News item ${newsId} gave no note: ${noNote.join('; ')}.`);
  }
  for (const note of notes) await store.save(note);
  return notes;
}
