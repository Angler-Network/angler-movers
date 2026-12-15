import type { Config, WhoKnewNote } from '@angler-movers/core';
import { WhoKnewCard } from '@/components/who-knew/who-knew-card.tsx';

/** The surface of a feed of Who knew rows, as the news feed of Angler News. */
export const FEED = 'surface-card overflow-hidden rounded-2xl';

/** The Who knew notes as one news feed: the token, the verdict, the news and the flow around it. */
export function WhoKnewRows({ notes, config }: { notes: readonly WhoKnewNote[]; config: Config }) {
  return (
    <ul className={FEED}>
      {notes.map((note) => (
        <WhoKnewCard key={note.id} note={note} config={config} />
      ))}
    </ul>
  );
}
