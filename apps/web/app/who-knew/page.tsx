import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { ExternalAnchor } from '@/components/external-link';
import { ListControls } from '@/components/list-controls';
import { OlderNotes } from '@/components/older-notes';
import { ShowMore } from '@/components/show-more';
import { WhoKnewRows } from '@/components/who-knew-rows';
import { countOlder, loadConfig, WHOKNEW_EMPTY } from '@/src/core';
import { paged, pageOf } from '@/src/paging';
import { listWhoKnew } from '@/src/who-knew';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Who knew?' };

export default async function WhoKnewList({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const config = loadConfig();
  const page = pageOf((await searchParams).page);
  const [all, older] = await Promise.all([listWhoKnew(config), countOlder(config)]);
  const { rows: notes, remaining } = paged(all, page, config.webPageSize);

  return (
    <>
      <h1 className="text-section font-semibold">Who knew?</h1>
      <p className="mb-2 mt-1 text-body text-app-muted">
        What traded in a token's top pools before a news item about it came out.{' '}
        <ExternalAnchor href={config.whoKnewDocsUrl} className="font-medium underline">
          How it works
        </ExternalAnchor>
      </p>
      <nav aria-label="More on Who knew" className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-body">
        <Link href="/who-knew/buyers" className="font-medium underline">
          Repeat early buyers
        </Link>
      </nav>
      <ListControls label="Filter the notes by token" />
      {notes.length === 0 ? (
        <p className="text-app-muted">
          {WHOKNEW_EMPTY}{' '}
          <ExternalAnchor href={config.whoKnewDocsUrl} className="font-medium underline">
            How the notes are written
          </ExternalAnchor>
        </p>
      ) : (
        <WhoKnewRows notes={notes} config={config} />
      )}
      <ShowMore
        href={`/who-knew?page=${page + 1}`}
        remaining={remaining}
        size={config.webPageSize}
      />
      <OlderNotes count={older.whoKnew} />
      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} always />
    </>
  );
}
