import { Newspaper, SearchX } from 'lucide-react';
import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution.tsx';
import { ExternalAnchor } from '@/components/external-link.tsx';
import { ListControls } from '@/components/list-controls.tsx';
import { ShowMore } from '@/components/show-more.tsx';
import { StateFrame } from '@/components/state-frame.tsx';
import { WhoKnewResult } from '@/components/who-knew-result.tsx';
import { WhoKnewRows } from '@/components/who-knew-rows.tsx';
import { WhoKnewViewChips } from '@/components/who-knew-view-chips.tsx';
import { WRITTEN_BY } from '@/components/written-by.tsx';
import { loadConfig, WHOKNEW_EMPTY } from '@/src/core.ts';
import { paged, pageOf } from '@/src/lib/paging';
import { listWhoKnew } from '@/src/who-knew/who-knew';
import { arranged, viewHref, viewOf } from '@/src/who-knew/who-knew-view';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Who knew?' };

export default async function WhoKnewList({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string | string[];
    order?: string | string[];
    show?: string | string[];
  }>;
}) {
  const config = loadConfig();
  const params = await searchParams;
  const page = pageOf(params.page);
  const view = viewOf(params);
  const listed = await listWhoKnew(config);
  const all = arranged(listed, config, view);
  const { rows: notes, remaining } = paged(all, page, config.webPageSize);

  return (
    <div data-wide>
      <h1 className="text-section font-semibold">Who knew?</h1>
      <p className="mb-2 mt-1 text-body text-app-muted">
        What traded in a token's top pools before a news item about it came out.{' '}
        {WRITTEN_BY.whoknew}.{' '}
        <ExternalAnchor href={config.whoKnewDocsUrl} className="font-medium underline">
          How it works
        </ExternalAnchor>
      </p>
      <nav aria-label="More on Who knew" className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-body">
        <Link href="/who-knew/buyers" className="font-medium underline">
          Repeat early buyers
        </Link>
      </nav>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <aside className="min-w-0 lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1">
          <WhoKnewResult notes={listed} config={config} current={view.show} />
        </aside>
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <WhoKnewViewChips view={view} />
          <ListControls
            label="Filter the notes by token"
            placeholder="Filter these notes"
            noun="note"
          />
          {notes.length === 0 ? (
            listed.length > 0 ? (
              <StateFrame
                icon={SearchX}
                title="No note matches this filter"
                action={
                  <Link
                    href="/who-knew"
                    className="inline-flex min-h-11 items-center text-body font-medium underline"
                  >
                    Show all notes
                  </Link>
                }
              />
            ) : (
              <StateFrame
                icon={Newspaper}
                title="No note yet"
                action={
                  <ExternalAnchor
                    href={config.whoKnewDocsUrl}
                    className="inline-flex min-h-11 items-center text-body font-medium underline"
                  >
                    How the notes are written
                  </ExternalAnchor>
                }
              >
                {WHOKNEW_EMPTY}
              </StateFrame>
            )
          ) : (
            <WhoKnewRows notes={notes} config={config} />
          )}
          <ShowMore
            href={viewHref(view, page + 1)}
            remaining={remaining}
            size={config.webPageSize}
          />
        </div>
      </div>
      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} always />
    </div>
  );
}
