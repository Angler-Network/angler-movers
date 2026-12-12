import type { Config, WhoKnewNote } from '@angler-movers/core';
import { ListCard } from '@/components/list-card';
import { WhoKnewCard } from '@/components/who-knew-card';

/** The Who knew notes as a list of cards: the token, the verdict, the news and the flow around it. */
export function WhoKnewRows({ notes, config }: { notes: readonly WhoKnewNote[]; config: Config }) {
  return (
    <ListCard>
      {notes.map((note) => (
        <WhoKnewCard key={note.id} note={note} config={config} />
      ))}
    </ListCard>
  );
}
