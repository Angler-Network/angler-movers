import type {
  Config,
  EarlyActiveNote,
  Evidence,
  RepeatReport,
  WhoKnewNote,
} from '@angler-movers/core';
import { createEarlyActive, createWhoKnew } from './core.ts';
import { shown } from './shown.ts';

/** Stored Who knew notes, newest first; demo mode adds the recorded event. A note that fails the grounding check is not shown. */
export async function listWhoKnew(config: Config): Promise<WhoKnewNote[]> {
  return shown(await createWhoKnew(config).list());
}

/** The id of the note a news id (digits) points to, as shown in the address: the first of the news item's notes. */
export async function noteIdOfNews(config: Config, newsId: string): Promise<string | undefined> {
  const notes = await listWhoKnew(config);
  return notes.find((note) => String(note.news.id) === newsId)?.id;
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

/** The notes of watched wallets buying a token with no news in the Angler feed, newest first, and how many wallets are watched. A note that fails the grounding check is not shown. */
export async function earlyActiveReport(
  config: Config,
): Promise<{ notes: EarlyActiveNote[]; watched: number }> {
  const early = createEarlyActive(config, createWhoKnew(config));
  const notes = shown(await early.list());
  return { notes, watched: await early.watched() };
}
