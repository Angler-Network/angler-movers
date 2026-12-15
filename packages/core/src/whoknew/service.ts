import { join } from 'node:path';
import { createNewsArrival, eventsOfNews, type NewsEvent, type NewsLog } from '../arrival/index.ts';
import { type Config, ConfigError } from '../config/config.ts';
import { groundedOnly } from '../note/index.ts';
import { createNewsSource, fetchNewsItem, type NewsSource } from '../sources/angler/index.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { isCurrent } from '../store/format.ts';
import { newestFirst } from '../store/json-dir.ts';
import { errorName } from '../util/error-name.ts';
import { fixturesRoot } from '../util/fixtures.ts';
import { HttpError } from '../util/http.ts';
import { readManifest } from '../util/manifest.ts';
import { MS_PER_SEC } from '../util/time.ts';
import { type Analyzer, createAnalyzer } from './analysis/analyzer.ts';
import { type Ranked, rankNotes, rankRules, strongest } from './analysis/rank.ts';
import { createRetitle } from './analysis/retitle.ts';
import { stillMapped } from './analysis/still-mapped.ts';
import { byPublication, flowFirst, type WhoKnewNote } from './note-schema.ts';
import { createWhoKnewStore, type WhoKnewStore } from './note-store.ts';
import { collectEvents, type RepeatReport, repeatEarlyBuyers } from './repeat/repeat.ts';
import { type WalletTrackReport, walletTrackRecords } from './repeat/track-record.ts';
import { type Audience, noNoteAnswer } from './view/no-note.ts';
import { runFirstPublicationBackfill } from './watch/first-publication-backfill.ts';
import { openPending } from './watch/pending.ts';
import { createWatcher, type Watcher, type WatcherOptions } from './watch/watcher.ts';

export class WhoKnewNotFoundError extends Error {
  override name = 'WhoKnewNotFoundError';
}

export interface WhoKnew {
  store: WhoKnewStore;
  /** Notes with flow first, newest publication first within each group. Demo mode adds the notes of the recorded news event. */
  list(): Promise<WhoKnewNote[]>;
  /**
   * The notes of `list` with their scores, the highest first: how far the flow before the news was
   * from normal and what the price did after. The "Unusual flow" and "With a price move" filters
   * read `unusual` and `priceMove` of each entry.
   */
  ranked(): Promise<Ranked<WhoKnewNote>[]>;
  /** The highest scoring note of the news of the last `WHOKNEW_LEAD_HOURS` hours, or undefined when none scores. */
  strongest(): Promise<Ranked<WhoKnewNote> | undefined>;
  /** Why a token or a news id has no stored note, as one answer: what CoinGecko and the Angler feed hold for it. Live mode reads both; demo mode says which event it replays. */
  whyNone(query: string, audience?: Audience): Promise<string>;
  get(id: string): Promise<WhoKnewNote | undefined>;
  /**
   * The notes of a news id (digits) or of a token (symbol or mint). Stored notes come first. With
   * `fetch` (the default), a news id that has none is read from Angler, analysed now and stored,
   * which costs calls; without it nothing outside the store is read or written, and the error names
   * no reason. Throws when nothing matches.
   */
  find(query: string, options?: { fetch?: boolean }): Promise<WhoKnewNote[]>;
  /**
   * The notes the repeat early buyers list and the watched wallets read: `list`, plus the notes of
   * earlier formats that would still be written for their news item (`stillMapped`). The figures they
   * read are stored items that a change of the note text does not alter.
   */
  repeatNotes(): Promise<WhoKnewNote[]>;
  /** The wallets among the largest buyers before more than one news item, from the grounded notes `repeatNotes` returns. */
  repeatBuyers(): Promise<RepeatReport>;
  /** The track record of every wallet that was a top net buyer before a note, from the same notes as `repeatBuyers`. */
  walletTracks(): Promise<WalletTrackReport>;
  /** The handler that `createNewsArrival` calls for each event. Resumes the events a stop left pending. */
  watcher(options: Pick<WatcherOptions, 'log' | 'signal' | 'onNote'>): Promise<Watcher>;
}

const NOT_FOUND = 404;
const NO_LOG: NewsLog = { info: () => undefined, warn: () => undefined, debug: () => undefined };

function matches(query: string, note: WhoKnewNote): boolean {
  const asId = /^\d+$/.test(query) ? Number(query) : undefined;
  return asId !== undefined
    ? note.news.id === asId
    : note.token.mint === query || note.token.symbol.toLowerCase() === query.toLowerCase();
}

/** One instance per process: it shares the CoinGecko source and its cache. */
export function createWhoKnew(
  config: Config,
  source: CoingeckoSource = coingeckoSource(config),
  warn: (message: string) => void = console.warn,
  analyzer: Analyzer = createAnalyzer(config, source, warn),
  news: NewsSource = createNewsSource(config),
): WhoKnew {
  const store = createWhoKnewStore(config, warn);

  async function analyseAll(
    events: readonly NewsEvent[],
    onSkip?: (reason: string) => void,
  ): Promise<WhoKnewNote[]> {
    const notes: WhoKnewNote[] = [];
    for (const event of events) {
      const note = await analyzer.analyze(event, onSkip);
      if (note) notes.push(note);
    }
    return notes;
  }

  /**
   * Demo mode analyses one news event: the one the recorder picked, whose trades it recorded. The
   * other recorded news has no trades from its time, so a note about it would show nothing.
   */
  const recordedEvent = async (event: NewsEvent): Promise<boolean> => {
    const recorded = (await readManifest(fixturesRoot(config))).whoknew;
    return recorded?.newsId === event.newsId && recorded.mint === event.mint;
  };

  /** The recorded event, analysed on the recorded trades. Never stored: it is the same every time. */
  let demo: Promise<WhoKnewNote[]> | undefined;
  const demoNotes = (): Promise<WhoKnewNote[]> => {
    demo ??= (async () => {
      const events: NewsEvent[] = [];
      await createNewsArrival(config, (event) => void events.push(event), NO_LOG, source).run(
        AbortSignal.abort(),
      );
      const recorded = await Promise.all(events.map(recordedEvent));
      return analyseAll(events.filter((_, index) => recorded[index]));
    })();
    return demo;
  };

  /**
   * Live mode tells a token apart by what CoinGecko and the Angler feed hold. Demo mode analyses one
   * recorded event only: it says which, instead of promising any news id.
   */
  async function notFoundMessage(query: string, audience?: Audience): Promise<string> {
    const found = `No stored Who knew note for ${query}.`;
    if (!config.demoMode && !/^\d+$/.test(query)) {
      return noNoteAnswer(config, { coingecko: source, news }, query, new Date(), audience);
    }
    if (!config.demoMode) {
      return `${found} Notes are written as news arrives (movers whoknew watch); movers whoknew <news-id> analyses one news item now.`;
    }
    const recorded = (await readManifest(fixturesRoot(config))).whoknew;
    return recorded
      ? `${found} Demo mode has one recorded news event: movers whoknew ${recorded.newsId}.`
      : `${found} Demo mode has no recorded news event.`;
  }

  async function list(): Promise<WhoKnewNote[]> {
    const stored = await store.list();
    if (!config.demoMode) return flowFirst(byPublication(stored));
    const known = new Set(stored.map((note) => note.id));
    const recorded = (await demoNotes()).filter((note) => !known.has(note.id));
    return flowFirst(byPublication([...stored, ...recorded]));
  }

  async function fromAngler(newsId: number): Promise<WhoKnewNote[]> {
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
    const notes = await analyseAll(events, (reason) => noNote.push(reason));
    if (notes.length === 0) {
      throw new WhoKnewNotFoundError(`News item ${newsId} gave no note: ${noNote.join('; ')}.`);
    }
    for (const note of notes) await store.save(note);
    return notes;
  }

  async function repeatNotes(): Promise<WhoKnewNote[]> {
    const earlier = (await store.listAllFormats()).filter(
      (note) =>
        !isCurrent('whoknew', note.format) && stillMapped(note, config.arrival.subjectFields),
    );
    return newestFirst([...(await list()), ...earlier]);
  }

  return {
    store,
    list,
    repeatNotes,
    async repeatBuyers() {
      const grounded = groundedOnly(await repeatNotes(), (note) =>
        warn(`Note ${note.id} is left out of the repeat early buyers.`),
      );
      return repeatEarlyBuyers(grounded, {
        maxWindows: config.whoKnew.repeatMaxWindows,
        minBuyUsd: config.whoKnew.minBuyUsd,
      });
    },
    async walletTracks() {
      const grounded = groundedOnly(await repeatNotes(), (note) =>
        warn(`Note ${note.id} is left out of the wallet track records.`),
      );
      return walletTrackRecords(collectEvents(grounded, config.whoKnew.minBuyUsd), {
        minRateNotes: config.whoKnew.trackMinRateNotes,
        makerQuantile: config.whoKnew.trackMakerQuantile,
      });
    },

    async ranked() {
      return rankNotes(await list(), rankRules(config));
    },
    async strongest() {
      return strongest(await this.ranked(), config.whoKnew.leadHours, Date.now());
    },

    async get(id) {
      return (
        (await store.get(id)) ??
        (config.demoMode ? (await demoNotes()).find((n) => n.id === id) : undefined)
      );
    },
    whyNone: notFoundMessage,
    async find(query, { fetch = true } = {}) {
      const found = (await list()).filter((note) => matches(query, note));
      if (found.length > 0) return found;
      const fetched =
        fetch && !config.demoMode && /^\d+$/.test(query) ? await fromAngler(Number(query)) : [];
      if (fetched.length > 0) return fetched;
      // Without fetch nothing outside the store is read, also not to say why no note exists.
      if (!fetch) throw new WhoKnewNotFoundError(`No stored Who knew note for ${query}.`);
      throw new WhoKnewNotFoundError(await notFoundMessage(query));
    },
    async watcher(options) {
      const pending = await openPending(join(config.dataDir, config.whoKnew.pendingFile));
      const watcher = createWatcher({
        ...options,
        analyzer,
        store,
        pending,
        delaySec: config.whoKnew.analysisDelaySec,
        refreshLagSec: config.prenews.indexLagSec,
        refreshTries: config.whoKnew.refreshTries,
        refreshRetrySec: config.whoKnew.refreshRetrySec,
        demo: config.demoMode,
        maxPerHour: config.whoKnew.maxPerHour,
        accept: async (event) =>
          !config.demoMode || (await recordedEvent(event)) || 'no recorded trades in demo mode',
        retitle: createRetitle(config),
      });
      watcher.resume();
      if (!config.demoMode) {
        runFirstPublicationBackfill({
          store,
          check: (note) => analyzer.firstPublication(note),
          attempts: new Map(),
          maxPerPass: config.grade.maxPerRun,
          maxAttempts: config.grade.maxAttempts,
          log: options.log,
          intervalMs: config.arrival.pollIntervalSec * MS_PER_SEC,
          signal: options.signal,
        }).catch((error: unknown) =>
          options.log.warn(`whoknew: first publication backfill stopped: ${errorName(error)}`),
        );
      }
      return watcher;
    },
  };
}
