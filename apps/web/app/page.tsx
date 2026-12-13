import type { MovingNow, Note } from '@angler-movers/core';
import { Radar } from 'lucide-react';
import Link from 'next/link';
import { AgentSteps } from '@/components/agent-steps';
import { type AskExample, AskForm } from '@/components/ask-form';
import { CoingeckoAttribution } from '@/components/attribution';
import { ListControls } from '@/components/list-controls';
import { MovingTable } from '@/components/moving-table';
import { ShowMore } from '@/components/show-more';
import { StateFrame } from '@/components/state-frame';
import { StatusStrip } from '@/components/status-strip';
import { BrandMark } from '@/components/ui/brand-mark';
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
import { poolOf, tokenMarkets } from '@/src/markets';
import { groupByToken, listMoving } from '@/src/moving';
import { sortRows, tabHref, tabOf } from '@/src/moving-tabs';
import { listNotes } from '@/src/notes';
import { paged, pageOf } from '@/src/paging';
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
  searchParams: Promise<{ page?: string | string[]; tab?: string | string[] }>;
}) {
  const config = loadConfig();
  const params = await searchParams;
  const page = pageOf(params.page);
  const tab = tabOf(params.tab);
  const [all, whoKnew] = await Promise.all([listNotes(config), listWhoKnew(config)]);
  const moving = await listMoving(config, all);
  const perToken = groupByToken(moving);
  const markets = await tokenMarkets(
    config,
    perToken.map(({ item }) => ({
      mint: item.move.token.mint,
      pool: poolOf((item.liquidity ?? item.volume ?? item.change)?.source.endpoint),
    })),
  );
  const movingPage = paged(sortRows(perToken, tab, markets), page, config.webPageSize);
  const status = await readStatus(config);
  const agent = await agentView(config);
  const strongest = strongestRecent(whoKnew, config, Date.now());
  const leadWhoKnew = strongest ?? leadNote(whoKnew);
  const [example] = config.demoMode ? await demoWallets(config) : [];
  const shown = leadWhoKnew ? [leadWhoKnew, ...all] : all;
  const footAttributes = shown.some(showsCoingecko);

  return (
    <div data-wide className="space-y-4">
      <StatusStrip status={status} demo={config.demoMode} />
      <section className="surface-card relative overflow-hidden rounded-2xl px-5 py-6 md:px-8 md:py-8">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-32 -top-40 size-[560px] rounded-full bg-[radial-gradient(closest-side,rgb(var(--app-brand)/0.14),transparent)]"
        />
        <BrandMark className="pointer-events-none absolute -right-10 top-4 hidden size-[260px] text-app-accent opacity-[0.06] md:block" />
        <h1 className="relative max-w-3xl text-[26px] font-semibold leading-[1.1] tracking-[-0.03em] md:text-[36px]">
          Who knew?{' '}
          <span className="bg-linear-to-r from-app-accent to-app-brand bg-clip-text text-transparent">
            The trades before the news,
          </span>{' '}
          for every Solana token.
        </h1>
        <p className="relative mt-2 max-w-xl text-[14px] leading-relaxed text-app-muted">
          What traded before each news item about a Solana token, and what the price did next. Every
          figure links to its source.
        </p>
        <div className="relative mt-5 max-w-2xl">
          <AskForm examples={askExamples(all, moving)} />
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <aside className="min-w-0 space-y-4 lg:col-start-2 lg:row-start-1">
          {leadWhoKnew ? (
            <WhoKnewLead
              note={leadWhoKnew}
              total={whoKnew.length}
              config={config}
              strongest={strongest !== undefined}
            />
          ) : (
            <p className="text-body">
              <Link href="/who-knew" className="font-medium underline">
                Who knew?
              </Link>{' '}
              shows what traded in a token's pools before a news item about it came out.
            </p>
          )}
          <WhoKnewResult notes={whoKnew} config={config} />
        </aside>
        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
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
            <MovingTable
              rows={movingPage.rows}
              markets={markets}
              tab={tab}
              siteDemo={config.demoMode}
              subtitle="One row per token. The move links to its source; price, 24h and 7d are read from CoinGecko."
            />
          )}
          <ShowMore
            href={`${tabHref(tab)}${tab === 'traded' ? '?' : '&'}page=${page + 1}`}
            remaining={movingPage.remaining}
            size={config.webPageSize}
          />
          <AgentSteps initial={agent} />
        </div>
      </div>
      <WalletPanel
        example={example}
        attribution={
          footAttributes
            ? undefined
            : { text: ATTRIBUTION_TEXT, url: config.attribution.coingeckoUrl }
        }
      />
      <CoingeckoAttribution notes={shown} url={config.attribution.coingeckoUrl} />
    </div>
  );
}
