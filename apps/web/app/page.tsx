import type { MovingNow, Note } from '@angler-movers/core';
import { Radar } from 'lucide-react';
import Link from 'next/link';
import { AgentSteps } from '@/components/agent-steps';
import { type AskExample, AskForm } from '@/components/ask-form';
import { CoingeckoAttribution } from '@/components/attribution';
import { ListControls } from '@/components/list-controls';
import { MovingCard } from '@/components/moving-card';
import { ShowMore } from '@/components/show-more';
import { StateFrame } from '@/components/state-frame';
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
  readStatus,
  showsCoingecko,
} from '@/src/core';
import { groupByToken, listMoving } from '@/src/moving';
import { listNotes } from '@/src/notes';
import { paged, pageOf } from '@/src/paging';
import { SITE_TITLE } from '@/src/share';
import { listWhoKnew } from '@/src/who-knew';
import { strongestRecent } from '@/src/who-knew-view';

export const dynamic = 'force-dynamic';

/**
 * Three examples for the field, from the move notes on the page: a symbol, the mint of another
 * token, and the latest mover. A token is used once, and each can be explained (in demo mode, each
 * has a recording).
 */
function askExamples(notes: readonly Note[], moving: readonly MovingNow[]): AskExample[] {
  const used = new Set<string>();
  const take = (mint: string | undefined) => {
    if (!mint || used.has(mint)) return false;
    used.add(mint);
    return true;
  };
  const symbol = notes.find((note) => take(note.move.token.mint))?.move.token;
  const mint = notes.find((note) => take(note.move.token.mint))?.move.token;
  const mover = moving.find((item) => take(item.move.token.mint))?.move.token;
  return [
    ...(symbol
      ? [{ label: symbol.symbol, query: symbol.symbol, title: `By symbol: ${symbol.symbol}` }]
      : []),
    ...(mint
      ? [{ label: `${mint.symbol} by mint`, query: mint.mint, title: `By mint: ${mint.mint}` }]
      : []),
    ...(mover
      ? [
          {
            label: `${mover.symbol}, moving now`,
            query: mover.mint,
            title: `A recent mover: ${mover.symbol}`,
          },
        ]
      : []),
  ];
}

export default async function NoteList({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const config = loadConfig();
  const page = pageOf((await searchParams).page);
  const [all, whoKnew] = await Promise.all([listNotes(config), listWhoKnew(config)]);
  const moving = await listMoving(config, all);
  const perToken = groupByToken(moving);
  const movingPage = paged(perToken, page, config.webPageSize);
  const status = await readStatus(config);
  const agent = await agentView(config);
  const strongest = strongestRecent(whoKnew, config, Date.now());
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
      <div className="mb-6 rounded-card border border-app-hairline bg-app-card shadow-card px-card-x py-card-y">
        <AskForm examples={askExamples(all, moving)} />
      </div>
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
      <ListControls
        label="Filter the moves by token"
        placeholder="Filter these moves"
        noun="move"
      />

      {moving.length === 0 ? (
        <StateFrame icon={Radar} title="Nothing is moving">
          No token has moved {config.detector.thresholdPct}% or more since the last check.
        </StateFrame>
      ) : (
        <ul className="grid gap-3">
          {movingPage.rows.map(({ item, count, since }) => (
            <MovingCard
              key={item.id}
              item={item}
              siteDemo={config.demoMode}
              writer={status.services.llm}
              passIntervalSec={config.detector.intervalSec}
              moves={{ count, since }}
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
