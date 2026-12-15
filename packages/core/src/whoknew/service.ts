import type { Config } from '../config/config.ts';
import { createNewsSource, type NewsSource } from '../sources/angler/index.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { type Analyzer, createAnalyzer } from './analysis/analyzer.ts';
import { type Ranked, rankNotes, rankRules, strongest } from './analysis/rank.ts';
import { createLookup } from './lookup.ts';
import { createNoteList } from './note-list.ts';
import type { WhoKnewNote } from './note-schema.ts';
import { createWhoKnewStore, type WhoKnewStore } from './note-store.ts';
import { createRepeatReports } from './repeat/repeat-reports.ts';
import type { RepeatReport } from './repeat/repeat-schema.ts';
import type { WalletTrackReport } from './repeat/track-record.ts';
import type { Audience } from './view/no-note.ts';
import { createDemoNotes } from './watch/demo-notes.ts';
import { startWatcher } from './watch/start-watcher.ts';
import type { Watcher, WatcherOptions } from './watch/watcher.ts';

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

/** One instance per process: it shares the CoinGecko source and its cache. */
export function createWhoKnew(
  config: Config,
  source: CoingeckoSource = coingeckoSource(config),
  warn: (message: string) => void = console.warn,
  analyzer: Analyzer = createAnalyzer(config, source, warn),
  news: NewsSource = createNewsSource(config),
): WhoKnew {
  const store = createWhoKnewStore(config, warn);
  const { list, get } = createNoteList(config, store, createDemoNotes(config, source, analyzer));
  const { whyNone, find } = createLookup(
    config,
    { coingecko: source, news, analyzer, store },
    list,
  );
  const { repeatNotes, repeatBuyers, walletTracks } = createRepeatReports(
    config,
    store,
    list,
    warn,
  );

  return {
    store,
    list,
    repeatNotes,
    repeatBuyers,
    walletTracks,
    async ranked() {
      return rankNotes(await list(), rankRules(config));
    },
    async strongest() {
      return strongest(await this.ranked(), config.whoKnew.leadHours, Date.now());
    },
    get,
    whyNone,
    find,
    watcher: (options) => startWatcher(config, { analyzer, store }, options),
  };
}
