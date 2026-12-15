import type { Note, SharedTransaction } from '@angler-movers/core';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge/badge.tsx';
import { sharedText } from '@/src/core.ts';
import { ageOf } from '@/src/lib/format/age.ts';

/**
 * Two pages a visitor can check in one click: one trade that is the evidence under several
 * headlines, and a move the watcher found with no one asking. A link with no data is left out.
 */
export function ProofLinks({
  tx,
  note,
}: {
  tx: SharedTransaction | undefined;
  note: Note | undefined;
}) {
  if (!tx && !note) return null;
  return (
    <ul className="surface-card space-y-2 rounded-2xl px-5 py-3 text-body [overflow-wrap:anywhere] md:px-8">
      {tx && (
        <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Badge>Rule-based check</Badge>
          <Link href={`/who-knew/tx/${tx.tx}`} className="underline">
            One trade under several headlines:{' '}
            <span className="font-medium">{sharedText([tx])}</span>
          </Link>
        </li>
      )}
      {note && (
        <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Badge>Watcher</Badge>
          <Link href={`/notes/${note.id}`} className="underline">
            A move the watcher found on its own:{' '}
            <span className="font-medium">
              {note.move.token.symbol}, {ageOf(note.createdAt)}
            </span>
          </Link>
          {note.followUp && <span className="text-app-muted">with its one-hour check</span>}
        </li>
      )}
    </ul>
  );
}
