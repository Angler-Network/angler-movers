import Link from 'next/link';
import { AgentSteps } from '@/components/agent-steps';
import { CoingeckoAttribution } from '@/components/attribution';
import { ListControls } from '@/components/list-controls';
import { MovingCard } from '@/components/moving-card';
import { ShowMore } from '@/components/show-more';
import { StatusStrip } from '@/components/status-strip';
import { WalletPanel } from '@/components/wallet-panel';
import { WhoKnewLead } from '@/components/who-knew-lead';
import { WhoKnewResult } from '@/components/who-knew-result';
import { agentView } from '@/src/agent-run';
import {
  ATTRIBUTION_TEXT,
  demoWallets,
  leadNote,
  loadConfig,
  pausedParts,
  readStatus,
  showsCoingecko,
} from '@/src/core';
import { listMoving } from '@/src/moving';
import { listNotes } from '@/src/notes';
import { paged, pageOf } from '@/src/paging';
import { SITE_TITLE } from '@/src/share';
import { listWhoKnew } from '@/src/who-knew';
import { strongestRecent } from '@/src/who-knew-view';

export const dynamic = 'force-dynamic';

export default async function NoteList({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const config = loadConfig();
  const page = pageOf((await searchParams).page);
  const [all, whoKnew] = await Promise.all([listNotes(config), listWhoKnew(config)]);
  const moving = await listMoving(config, all);
  const movingPage = paged(moving, page, config.webPageSize);
  const status = await readStatus(config);
  const agent = await agentView(config);
  const strongest = strongestRecent(whoKnew, config, Date.now());
  const mintCounts = moving.reduce((counts, { move }) => {
    counts.set(move.token.mint, (counts.get(move.token.mint) ?? 0) + 1);
    return counts;
  }, new Map<string, number>());
  const repeatedMints = new Set(
    [...mintCounts].filter(([, count]) => count > 1).map(([mint]) => mint),
  );
  const writerPaused = pausedParts(status).some(({ service }) => service === 'llm');
  const leadWhoKnew = strongest ?? leadNote(whoKnew);
  const [example] = config.demoMode ? await demoWallets(config) : [];
  const shown = leadWhoKnew ? [leadWhoKnew, ...all] : all;
  const footAttributes = shown.some(showsCoingecko);

  return (
    <>
      <StatusStrip status={status} demo={config.demoMode} />
      <section className="mb-6">
        <h1 className="text-section font-semibold">{SITE_TITLE}</h1>
        <p className="mt-1 text-body text-app-muted">
          For each news item about a Solana token, the agent shows what traded in the minutes before
          it and what the price did next. Tokens that move with no news come after. Every figure
          links to its source.
        </p>
      </section>
      <AgentSteps initial={agent} />
      <WhoKnewResult notes={whoKnew} config={config} className="mb-4" />
      {leadWhoKnew ? (
        <WhoKnewLead
          note={leadWhoKnew}
          total={whoKnew.length}
          config={config}
          strongest={strongest !== undefined}
        />
      ) : (
        <p className="mb-6 text-body">
          <Link href="/who-knew" className="font-medium underline">
            Who knew?
          </Link>{' '}
          shows what traded in a token's pools before a news item about it came out.
        </p>
      )}
      <h2 className="text-section font-semibold">Moving now</h2>
      <p className="mb-4 text-body text-app-muted">Newest first.</p>
      <ListControls label="Filter the moves by token" placeholder="Filter these moves" />

      {moving.length === 0 ? (
        <p className="text-body text-app-muted">
          No token has moved {config.detector.thresholdPct}% or more since the last check.
        </p>
      ) : (
        <ul className="grid gap-3">
          {movingPage.rows.map((item) => (
            <MovingCard
              key={item.id}
              item={item}
              siteDemo={config.demoMode}
              writerPaused={writerPaused}
              showPool={repeatedMints.has(item.move.token.mint)}
            />
          ))}
        </ul>
      )}
      <ShowMore
        href={`/?page=${page + 1}`}
        remaining={movingPage.remaining}
        size={config.webPageSize}
      />
      <div className="mt-8">
        <WalletPanel
          example={example}
          attribution={
            footAttributes
              ? undefined
              : { text: ATTRIBUTION_TEXT, url: config.attribution.coingeckoUrl }
          }
        />
      </div>
      <CoingeckoAttribution notes={shown} url={config.attribution.coingeckoUrl} />
    </>
  );
}
