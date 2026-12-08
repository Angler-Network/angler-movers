import type {
  Config,
  EarlyActiveNote,
  Evidence,
  RepeatReport,
  WhoKnewNote,
} from '@angler-movers/core';
import { checkGrounding, createEarlyActive, createWhoKnew, describeIssues } from './core.ts';

function grounded(notes: readonly WhoKnewNote[]): WhoKnewNote[] {
  return notes.filter((note) => {
    const result = checkGrounding(note.draft, note.evidence);
    if (!result.ok) console.warn(`Note ${note.id} is not shown:\n${describeIssues(result.issues)}`);
    return result.ok;
  });
}

/** Stored Who knew notes, newest first; demo mode adds the recorded event. A note that fails the grounding check is not shown. */
export async function listWhoKnew(config: Config): Promise<WhoKnewNote[]> {
  return grounded(await createWhoKnew(config).list());
}

export async function getWhoKnew(config: Config, id: string): Promise<WhoKnewNote | undefined> {
  const note = await createWhoKnew(config).get(id);
  return note && grounded([note])[0];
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
  const notes = (await early.list()).filter((note) => {
    const result = checkGrounding(note.draft, note.evidence);
    if (!result.ok) console.warn(`Note ${note.id} is not shown:\n${describeIssues(result.issues)}`);
    return result.ok;
  });
  return { notes, watched: await early.watched() };
}
