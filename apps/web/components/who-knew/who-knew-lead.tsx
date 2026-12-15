import type { Config, WhoKnewNote } from '@angler-movers/core';
import Link from 'next/link';
import { WrittenBy } from '@/components/note/text/written-by.tsx';
import { WhoKnewCard } from '@/components/who-knew/who-knew-card.tsx';
import { FEED } from '@/components/who-knew/who-knew-rows.tsx';

const lastHours = (hours: number) =>
  hours % 24 === 0 ? `${hours / 24} ${hours === 24 ? 'day' : 'days'}` : `${hours} hours`;

/** The headline feature on the first screen: one Who knew note, and the way to the rest. */
export function WhoKnewLead({
  note,
  total,
  config,
  strongest,
}: {
  note: WhoKnewNote;
  total: number;
  config: Config;
  /** The note is the strongest of the last `leadHours`; otherwise it is the latest one. */
  strongest: boolean;
}) {
  return (
    <section aria-labelledby="whoknew-lead" className="mb-8">
      <h2 id="whoknew-lead" className="text-section font-semibold">
        Before the news
      </h2>
      <p className="mb-3 mt-1 text-body text-app-muted">
        {strongest
          ? `The strongest of the last ${lastHours(config.whoKnew.leadHours)}: the flow furthest from normal before a news item, with the price change after it.`
          : "The latest note: what traded in a token's pools before a news item about it came out."}
      </p>
      <WrittenBy kind="whoknew" className="-mt-2 mb-3" />
      <ul className={FEED}>
        <WhoKnewCard note={note} config={config} />
      </ul>
      <Link href="/who-knew" className="mt-2 inline-block text-body font-medium underline">
        {total === 1 ? 'The Who knew list (1 note)' : `All ${total} Who knew notes`}
      </Link>
    </section>
  );
}
