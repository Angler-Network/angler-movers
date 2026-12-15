import type { AgentRun, Note, SharedTransaction } from '@angler-movers/core';

/**
 * The transaction that is the evidence under the most headlines, from the shared transactions of the
 * repeat early buyers; a tie goes to the larger purchase, then to the signature, so the pick is stable.
 * A signature listed under more than one wallet is one transaction: its headlines are joined.
 */
export function mostSharedTransaction(
  buyers: readonly { shared: readonly SharedTransaction[] }[],
): SharedTransaction | undefined {
  const byTx = new Map<string, SharedTransaction>();
  for (const group of buyers.flatMap((buyer) => buyer.shared)) {
    const seen = byTx.get(group.tx);
    byTx.set(
      group.tx,
      seen ? { ...seen, noteIds: [...new Set([...seen.noteIds, ...group.noteIds])] } : group,
    );
  }
  return [...byTx.values()].sort(
    (a, b) => b.noteIds.length - a.noteIds.length || b.txUsd - a.txUsd || a.tx.localeCompare(b.tx),
  )[0];
}

/**
 * The newest shown note the move watcher wrote, one with its one-hour check first. Only the watcher
 * writes the run log, so a note no run names was asked for on demand and is left out.
 */
export function watcherNote<T extends Pick<Note, 'id' | 'createdAt' | 'followUp'>>(
  runs: readonly Pick<AgentRun, 'outcome'>[],
  notes: readonly T[],
): T | undefined {
  const written = new Set(
    runs.flatMap((run) =>
      run.outcome?.kind === 'note' && run.outcome.noteId ? [run.outcome.noteId] : [],
    ),
  );
  const found = notes
    .filter((note) => written.has(note.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return found.find((note) => note.followUp) ?? found[0];
}
