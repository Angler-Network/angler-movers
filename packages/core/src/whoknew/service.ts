import { join } from 'node:path';
import type { Config } from '../config/config.ts';
import { groundedOnly } from '../note/index.ts';
import { createNewsSource, type NewsSource } from '../sources/angler/index.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { isCurrent } from '../store/format.ts';
import { newestFirst } from '../store/json-dir.ts';
import { errorName } from '../util/error-name.ts';
import { MS_PER_SEC } from '../util/time.ts';
import { type Analyzer, createAnalyzer } from './analysis/analyzer.ts';
import { type Ranked, rankNotes, rankRules, strongest } from './analysis/rank.ts';
import { createRetitle } from './analysis/retitle.ts';
import { stillMapped } from './analysis/still-mapped.ts';
import { notesFromAngler, notFoundMessage, WhoKnewNotFoundError } from './lookup.ts';
import { byPublication, flowFirst, type WhoKnewNote } from './note-schema.ts';
import { createWhoKnewStore, type WhoKnewStore } from './note-store.ts';
import { repeatEarlyBuyers } from './repeat/repeat.ts';
import { collectEvents } from './repeat/repeat-events.ts';
import type { RepeatReport } from './repeat/repeat-schema.ts';
import { type WalletTrackReport, walletTrackRecords } from './repeat/track-record.ts';
import type { Audience } from './view/no-note.ts';
import { createDemoNotes, recordedEvent } from './watch/demo-notes.ts';
import { runFirstPublicationBackfill } from './watch/first-publication-backfill.ts';
import { openPending } from './watch/pending.ts';
import { createWatcher, type Watcher, type WatcherOptions } from './watch/watcher.ts';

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

  const demoNotes = createDemoNotes(config, source, analyzer);
  const notFound = (query: string, audience?: Audience) =>
    notFoundMessage(config, { coingecko: source, news }, query, audience);

  async function list(): Promise<WhoKnewNote[]> {
    const stored = await store.list();
    if (!config.demoMode) return flowFirst(byPublication(stored));
    const known = new Set(stored.map((note) => note.id));
    const recorded = (await demoNotes()).filter((note) => !known.has(note.id));
    return flowFirst(byPublication([...stored, ...recorded]));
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
    whyNone: notFound,
    async find(query, { fetch = true } = {}) {
      const found = (await list()).filter((note) => matches(query, note));
      if (found.length > 0) return found;
      const fetched =
        fetch && !config.demoMode && /^\d+$/.test(query)
          ? await notesFromAngler(config, source, analyzer, store, Number(query))
          : [];
      if (fetched.length > 0) return fetched;
      // Without fetch nothing outside the store is read, also not to say why no note exists.
      if (!fetch) throw new WhoKnewNotFoundError(`No stored Who knew note for ${query}.`);
      throw new WhoKnewNotFoundError(await notFound(query));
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
          !config.demoMode ||
          (await recordedEvent(config, event)) ||
          'no recorded trades in demo mode',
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
