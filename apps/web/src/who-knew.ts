import type {
  Config,
  EarlyActiveNote,
  Evidence,
  RepeatReport,
  WalletLine,
  WhoKnewNote,
} from '@angler-movers/core';
import {
  coingeckoSource,
  createEarlyActive,
  createWhoKnew,
  isCurrent,
  walletLines,
} from './core.ts';
import { shown } from './shown.ts';

/** Stored Who knew notes, newest first; demo mode adds the recorded event. A note that fails the grounding check is not shown. */
export async function listWhoKnew(config: Config): Promise<WhoKnewNote[]> {
  return shown(await createWhoKnew(config).list());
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

/** The wallets among the largest buyers before more than one news item, from the grounded notes. */
export async function repeatBuyersReport(config: Config): Promise<RepeatReport> {
  return createWhoKnew(config).repeatBuyers();
}

/** The list with the CoinGecko line of each wallet. Without a key, or when CoinGecko does not answer, the lines are left out and the list stands. */
export async function repeatBuyersView(
  config: Config,
): Promise<{ report: RepeatReport; lines: Map<string, WalletLine> }> {
  const report = await repeatBuyersReport(config);
  if (report.buyers.length === 0) return { report, lines: new Map() };
  try {
    const lines = await walletLines(config, coingeckoSource(config), report.buyers, console.warn);
    return { report, lines };
  } catch (error) {
    console.warn(`The CoinGecko lines of the wallets were left out: ${String(error)}`);
    return { report, lines: new Map() };
  }
}

/** The notes of watched wallets buying a token with no news in the Angler feed, newest first, and how many wallets are watched. A note that fails the grounding check is not shown. */
export async function earlyActiveReport(
  config: Config,
): Promise<{ notes: EarlyActiveNote[]; watched: number }> {
  const early = createEarlyActive(config, createWhoKnew(config));
  const notes = shown(await early.list());
  return { notes, watched: await early.watched() };
}
