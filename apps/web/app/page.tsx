import { Radar } from 'lucide-react';
import Link from 'next/link';
import { AgentSteps } from '@/components/agent-steps';
import { AskForm } from '@/components/ask-form';
import { CoingeckoAttribution } from '@/components/attribution';
import { AttributionLine } from '@/components/attribution-line';
import { ListControls } from '@/components/list-controls';
import { MovingTable } from '@/components/moving-table';
import { ProofLinks } from '@/components/proof-links';
import { ShowMore } from '@/components/show-more';
import { StateFrame } from '@/components/state-frame';
import { StatusStrip } from '@/components/status-strip';
import { BrandMark } from '@/components/ui/brand-mark';
import { type TapeItem, TickerTape } from '@/components/ui/ticker-tape';
import { WalletPanel } from '@/components/wallet-panel';
import { WhoKnewLead } from '@/components/who-knew-lead';
import { WhoKnewResult } from '@/components/who-knew-result';
import { agentView } from '@/src/agent-run';
import { askExamples } from '@/src/ask-examples';
import { coingeckoAttribution } from '@/src/attribution';
import { demoWallets, formatPrice, leadNote, loadConfig, readStatus } from '@/src/core';
import { coverageLines } from '@/src/coverage';
import { mostSharedTransaction, watcherNote } from '@/src/home-proof';
import { poolOf, tokenMarkets } from '@/src/markets';
import { groupByToken, listMoving } from '@/src/moving';
import { sortRows, tabHref, tabOf, withYoungPools } from '@/src/moving-tabs';
import { listNotes } from '@/src/notes';
import { paged, pageOf } from '@/src/paging';
import { listWhoKnew, repeatBuyersReport } from '@/src/who-knew';
import { strongestRecent } from '@/src/who-knew-view';

export const dynamic = 'force-dynamic';

/**
 * Three examples for the field, from the move notes on the page: a symbol, the mint of another
 * token, and the latest mover. A token is used once, and each can be explained (in demo mode, each
 * has a recording).
 */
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
  const read = await tokenMarkets(
    config,
    perToken.map(({ item }) => ({
      mint: item.move.token.mint,
      pool: poolOf((item.pool ?? item.liquidity)?.source.url),
    })),
  );
  const markets = withYoungPools(read, perToken, Date.now());
  const tape: TapeItem[] = perToken.flatMap(({ item: { move } }) => {
    const market = markets.get(move.token.mint);
    return market?.price !== undefined && market.change24h !== undefined
      ? [
          {
            symbol: move.token.symbol,
            mint: move.token.mint,
            price: formatPrice(market.price),
            change24h: market.change24h,
          },
        ]
      : [];
  });
  const movingPage = paged(sortRows(perToken, tab, markets), page, config.webPageSize);
  const status = await readStatus(config);
  const coverage = coverageLines(status, {
    intervalSec: config.detector.intervalSec,
    demo: config.demoMode,
  });
  const [agent, repeat] = await Promise.all([
    agentView(config),
    // The link is extra: when the report cannot be read the page shows without it.
    repeatBuyersReport(config).catch((error: unknown) => {
      console.warn(`The shared transaction link was left out: ${String(error)}`);
      return { buyers: [] };
    }),
  ]);
  const sharedTx = mostSharedTransaction(repeat.buyers);
  const watched = watcherNote(agent.fromNotes ? [] : agent.finished, all);
  const strongest = strongestRecent(whoKnew, config, Date.now());
  const leadWhoKnew = strongest ?? leadNote(whoKnew);
  const [example] = config.demoMode ? await demoWallets(config) : [];
  const shown = leadWhoKnew ? [leadWhoKnew, ...all] : all;
  const attribution = coingeckoAttribution(config);

  return (
    <div data-wide className="space-y-4">
      <StatusStrip status={status} demo={config.demoMode} />
      <section className="surface-card relative overflow-hidden rounded-2xl px-5 py-5 md:px-8 md:py-8">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-32 -top-40 size-[560px] rounded-full bg-[radial-gradient(closest-side,rgb(var(--app-brand)/0.14),transparent)]"
        />
        <BrandMark className="pointer-events-none absolute -right-10 top-4 hidden size-[260px] text-app-accent opacity-[0.06] md:block" />
        <h1 className="relative max-w-3xl text-[26px] font-semibold leading-[1.1] tracking-[-0.03em] md:text-[36px]">
          See what traded{' '}
          <span className="bg-linear-to-r from-app-accent to-app-brand bg-clip-text text-transparent">
            before the news.
          </span>
        </h1>
        <p className="relative mt-2 max-w-xl text-[13px] leading-relaxed text-app-muted md:text-[14px]">
          An autonomous Solana research agent: it watches moves, investigates the onchain trades
          around them and checks its own calls against CoinGecko data. Every figure links to its
          source.
        </p>
        <ul className="relative mt-2 max-w-xl space-y-0.5 text-[13px] leading-relaxed text-app-muted">
          <li>{coverage.watched}</li>
          <li>{coverage.onDemand}</li>
        </ul>
        <div className="relative mt-4 max-w-2xl md:mt-5">
          <AskForm examples={askExamples(all)} />
        </div>
        {/* On a phone the agent panel below has the same link; the hero ends sooner so it shows. */}
        <p className="relative mt-3 hidden text-body sm:block">
          <Link href="/run" className="font-medium underline">
            Watch the agent work
          </Link>
          <span className="text-app-muted">: one recorded run, step by step</span>
        </p>
      </section>
      <ProofLinks tx={sharedTx} note={watched} />
      <AgentSteps initial={agent} />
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
              attribution={attribution}
              subtitle="One row per token. The move links to its source; price, 24h and 7d are read from CoinGecko."
            />
          )}
          <ShowMore
            href={`${tabHref(tab)}${tab === 'traded' ? '?' : '&'}page=${page + 1}`}
            remaining={movingPage.remaining}
            size={config.webPageSize}
          />
        </div>
      </div>
      <WalletPanel example={example} attribution={attribution} />
      <CoingeckoAttribution notes={shown} url={config.attribution.coingeckoUrl} />
      {tape.length > 0 && (
        <div className="sticky bottom-tab-bar z-20 -mx-4 flex border-t border-app-hairline bg-app-panel/90 py-1.5 backdrop-blur sm:bottom-0 md:-mx-6">
          <TickerTape items={tape} />
          {/* Under 360 px the tape would hold one token; the Moving now table above carries the line. */}
          <AttributionLine
            text={attribution.text}
            url={attribution.url}
            className="hidden shrink-0 self-center whitespace-nowrap px-3 min-[360px]:block"
          />
        </div>
      )}
    </div>
  );
}
