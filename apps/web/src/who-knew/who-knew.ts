import type {
  Config,
  EarlyActiveNote,
  Evidence,
  RepeatEvent,
  RepeatReport,
  TxCheck,
  WalletLine,
  WalletTrack,
  WalletTrackReport,
  WhoKnewNote,
} from '@angler-movers/core';
import {
  coingeckoSource,
  createEarlyActive,
  createTxChecker,
  createWhoKnew,
  isCurrent,
  walletLines,
} from '../core.ts';
import { kept } from '../lib/cache/kept.ts';
import { shown } from '../lib/cache/shown.ts';

/**
 * Stored Who knew notes, newest first; demo mode adds the recorded event. A note that fails the
 * grounding check is not shown. Kept `webHomeCacheSec`: a visit past it is served the kept copy
 * while a new one is read, so no page waits for the store.
 */
export async function listWhoKnew(config: Config): Promise<WhoKnewNote[]> {
  return kept('whoknew-list', config.webHomeCacheSec, async () =>
    shown(await createWhoKnew(config).list()),
  );
}

/** The notes an earlier build wrote: stored, with their text hidden. */
async function earlierWhoKnew(config: Config): Promise<WhoKnewNote[]> {
  const all = await createWhoKnew(config).store.listAllFormats();
  return all.filter((note) => !isCurrent('whoknew', note.format));
}

/** The id of the note a news id (digits) points to, as shown in the address: the first of the news item's notes, of the current version, else of an earlier one. */
export async function noteIdOfNews(config: Config, newsId: string): Promise<string | undefined> {
  const matches = (note: WhoKnewNote) => String(note.news.id) === newsId;
  return (
    (await listWhoKnew(config)).find(matches)?.id ??
    // A note written after the kept list was read is found in the store.
    shown(await createWhoKnew(config).list()).find(matches)?.id ??
    (await earlierWhoKnew(config)).find(matches)?.id
  );
}

/** A stored note of an earlier version, for the page that says it exists and is hidden. */
export async function getEarlierWhoKnew(
  config: Config,
  id: string,
): Promise<WhoKnewNote | undefined> {
  return (await earlierWhoKnew(config)).find((note) => note.id === id);
}

export async function getWhoKnew(config: Config, id: string): Promise<WhoKnewNote | undefined> {
  const note = await createWhoKnew(config).get(id);
  return note && shown([note])[0];
}

/** "complete" only when every series the note describes holds the whole window. */
export function windowCoverage(
  evidence: readonly Pick<Evidence, 'label' | 'value'>[],
): 'complete' | 'partial' {
  const flags = evidence.filter((item) => item.label.startsWith('Data covers the whole window'));
  return flags.length > 0 && flags.every((item) => item.value === 'yes') ? 'complete' : 'partial';
}

/**
 * The wallets among the largest buyers before more than one news item, from the grounded notes. It
 * reads every stored note, so the process keeps it `webReportCacheSec`; the page and the route share it.
 */
export async function repeatBuyersReport(config: Config): Promise<RepeatReport> {
  return kept('repeat-report', config.webReportCacheSec, () =>
    createWhoKnew(config).repeatBuyers(),
  );
}

/** The track record of every wallet that was a top net buyer before a note. It reads every stored note, so it is kept like the repeat early buyers report. */
export async function walletTrackReport(config: Config): Promise<WalletTrackReport> {
  return kept('wallet-track', config.webReportCacheSec, () => createWhoKnew(config).walletTracks());
}

/** What Solana says about a transaction, kept once read; undefined when the node did not answer, so a view shows the link match only. */
export async function checkedTransaction(
  config: Config,
  signature: string,
): Promise<TxCheck | undefined> {
  try {
    return await kept(`tx-check:${signature}`, config.webReportCacheSec, () =>
      createTxChecker(config)(signature),
    );
  } catch (error) {
    console.warn(`The transaction was not checked on Solana: ${String(error)}`);
    return undefined;
  }
}

/** One event of a listed wallet whose largest transaction is the one asked for, with the wallet. */
export type SharedEvent = RepeatEvent & { wallet: string; walletUrl: string };

/** The events of the listed wallets whose largest transaction is `signature`, oldest publication first. */
export async function eventsOfTransaction(
  config: Config,
  signature: string,
): Promise<SharedEvent[]> {
  const { buyers } = await repeatBuyersReport(config);
  return buyers
    .flatMap(({ wallet, walletUrl, events }) =>
      events.map((event) => ({ ...event, wallet, walletUrl })),
    )
    .filter((event) => event.tx === signature)
    .sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
}

/** The CoinGecko line of each wallet. Without a key, or when CoinGecko does not answer, the lines are left out and the list stands. */
async function linesOf(config: Config, report: RepeatReport): Promise<Map<string, WalletLine>> {
  try {
    return await walletLines(config, coingeckoSource(config), report.buyers, console.warn);
  } catch (error) {
    console.warn(`The CoinGecko lines of the wallets were left out: ${String(error)}`);
    return new Map();
  }
}

/** The list with the CoinGecko line and the track record of each wallet; the lines cost CoinGecko calls, so they are kept as long as the report. */
export async function repeatBuyersView(config: Config): Promise<{
  report: RepeatReport;
  lines: Map<string, WalletLine>;
  tracks: Map<string, WalletTrack>;
}> {
  const [report, track] = await Promise.all([
    repeatBuyersReport(config),
    walletTrackReport(config),
  ]);
  const tracks = new Map(track.wallets.map((wallet) => [wallet.wallet, wallet]));
  if (report.buyers.length === 0) return { report, lines: new Map(), tracks };
  const lines = await kept('wallet-lines', config.webReportCacheSec, () => linesOf(config, report));
  return { report, lines, tracks };
}

/**
 * The notes of watched wallets buying a token with no news in the Angler feed, newest first, how
 * many wallets are watched, and the ids of the Who knew notes shown, which an earlier event links to.
 * A note that fails the grounding check is not shown. It reads every stored note, so the process
 * keeps it `webReportCacheSec`.
 */
export async function earlyActiveReport(
  config: Config,
): Promise<{ notes: EarlyActiveNote[]; watched: number; shownIds: ReadonlySet<string> }> {
  return kept('early-active', config.webReportCacheSec, async () => {
    const early = createEarlyActive(config, createWhoKnew(config));
    const [notes, watched, whoKnew] = await Promise.all([
      early.list(),
      early.watched(),
      listWhoKnew(config),
    ]);
    return { notes: shown(notes), watched, shownIds: new Set(whoKnew.map((note) => note.id)) };
  });
}
