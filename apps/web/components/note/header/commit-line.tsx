import type { WhoKnewNote } from '@angler-movers/core';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { commitView, loadConfig } from '@/src/core.ts';

/**
 * What the note says of its record on chain: when it was committed and, where it was sent, the
 * explorer page of the memo. A note stored with no key set shows nothing.
 */
export function CommitLine({ note }: { note: Pick<WhoKnewNote, 'id' | 'commit'> }) {
  const view = commitView(note, loadConfig().solana);
  if (!view) return null;
  return (
    <details className="text-body text-app-muted">
      <summary className="min-h-11 cursor-pointer py-2">
        {view.text}
        {view.url && (
          <>
            {' '}
            <ExternalAnchor href={view.url} className="font-medium underline">
              Memo on the explorer
            </ExternalAnchor>
          </>
        )}
      </summary>
      <p className="pb-2">{view.howTo}</p>
    </details>
  );
}
